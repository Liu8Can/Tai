//! The live displays (设置 › 实时显示), all on one thread, `tai-live`, that starts with the first of them: the taskbar
//! timer. Plain windows with a picture, no second WebView. Numbers: `tai_core::live`, places: `tai_core::live_place`.
//!
//! The thread and the main thread never wait for each other: everything goes through posted messages.

mod draw;
mod menu;
mod window;

use std::cell::RefCell;
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::atomic::{AtomicIsize, Ordering};
use std::sync::mpsc::{channel, Sender};
use std::sync::Arc;
use std::time::{Duration, Instant};

use chrono::{Local, Timelike};
use parking_lot::Mutex;
use tai_core::config::LivePatch;
use tai_core::i18n::{lang, tr};
use tai_core::live::{clock_text, StripView};
use tai_core::live_paint::{strip_width, Canvas, Plate, DARK, LIGHT};
use tai_core::live_place::{place, px, screen_at, screen_of, spot_at, strip_hidden, Anchor, Kind, LiveState, MonView, Screen, Spot};
use tai_core::screens::{bar_above, BarItems, light_themes, notify_state, screens, top_windows, STRIP_HEIGHT};
use tai_core::session::State;
use tai_core::tracker::Shared;
use tauri::{AppHandle, Manager};
use windows::Win32::Foundation::{HWND, LPARAM, POINT, WPARAM};
use windows::Win32::UI::Accessibility::{SetWinEventHook, UnhookWinEvent, HWINEVENTHOOK};
use windows::Win32::UI::HiDpi::{GetSystemMetricsForDpi, SetThreadDpiAwarenessContext, DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2};
use windows::Win32::UI::WindowsAndMessaging::{
    DestroyWindow, DispatchMessageW, GetCursorPos, GetMessageW, KillTimer, PostMessageW, SetTimer, SetWindowPos, ShowWindow, TranslateMessage,
    EVENT_SYSTEM_FOREGROUND, HWND_TOPMOST, MSG, SM_CXDRAG, SM_CYDRAG, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE, SWP_NOZORDER, SW_HIDE, SW_SHOWNOACTIVATE,
    WINEVENT_OUTOFCONTEXT,
};

use crate::AppState;
use draw::{Font, Gdi};
use window::{MSG_FRONT, MSG_LOOK, MSG_QUIT};

/// The control window; 0 = the thread does not run, -1 = it is starting.
static CONTROL: AtomicIsize = AtomicIsize::new(0);
/// Only one caller starts the thread.
static STARTING: Mutex<()> = Mutex::new(());

const TIMER: usize = 1;
/// While something is full screen it only looks whether that is over.
const HIDDEN_MS: u32 = 2000;
/// What is on the taskbar is asked that often, and a moment after another window came to the front: a program that was
/// started has its button by then.
const BAR_EVERY: Duration = Duration::from_secs(10);
const BAR_AFTER_FRONT: Duration = Duration::from_millis(700);
/// The first answer is waited for that long.
const BAR_FIRST: Duration = Duration::from_millis(1500);

fn post(msg: u32) {
    let h = CONTROL.load(Ordering::SeqCst);
    if h > 0 {
        unsafe {
            let _ = PostMessageW(Some(HWND(h as _)), msg, WPARAM(0), LPARAM(0));
        }
    }
}

/// Bring the displays in line with the settings. From any thread, never waits.
pub fn apply(app: &AppHandle) {
    let _one = STARTING.lock();
    if CONTROL.load(Ordering::SeqCst) != 0 {
        return post(MSG_LOOK);
    }
    if !app.state::<AppState>().shared.config.read().live.strip {
        return;
    }
    CONTROL.store(-1, Ordering::SeqCst);
    let h = app.clone();
    if let Err(e) = std::thread::Builder::new().name("tai-live".into()).spawn(move || run(h)) {
        log::error!("live display: {e}");
        CONTROL.store(0, Ordering::SeqCst);
    }
}

/// The language or the theme changed.
pub fn restyle() {
    post(MSG_LOOK);
}

pub fn quit() {
    post(MSG_QUIT);
}

thread_local! {
    static LIVE: RefCell<Option<Displays>> = const { RefCell::new(None) };
}

/// None when the thread is in the middle of something: Windows can call a window while one of its functions runs.
fn with<R>(f: impl FnOnce(&mut Displays) -> R) -> Option<R> {
    LIVE.with(|l| l.try_borrow_mut().ok()?.as_mut().map(f))
}

fn run(app: AppHandle) {
    let started = (|| -> windows::core::Result<HWND> {
        unsafe { SetThreadDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2) };
        let control = window::control()?;
        LIVE.with(|l| *l.borrow_mut() = Some(Displays::new(app, control)));
        Ok(control)
    })();
    match started {
        Ok(h) => CONTROL.store(h.0 as isize, Ordering::SeqCst),
        Err(e) => {
            log::error!("live display: {e}");
            // Not again before the next start: the window class may exist by now.
            return;
        }
    }
    // The settings may have changed since the thread was asked for.
    with(|l| l.look());
    let mut m = MSG::default();
    unsafe {
        while GetMessageW(&mut m, None, 0, 0).0 > 0 {
            let _ = TranslateMessage(&m);
            DispatchMessageW(&m);
        }
    }
}

unsafe extern "system" fn front_changed(_: HWINEVENTHOOK, _: u32, _: HWND, _: i32, _: i32, _: u32, _: u32) {
    post(MSG_FRONT);
}

/// Taskbar window → what is on it.
type Taken = HashMap<isize, Vec<(i32, i32)>>;

/// Asks Explorer what is on the taskbars, on a thread of its own, and posts [`MSG_LOOK`] when the answer is new.
struct BarWatch {
    ask: Sender<Vec<isize>>,
    answer: Arc<Mutex<Option<Taken>>>,
    since: Instant,
    /// When to ask again.
    due: Instant,
}

impl BarWatch {
    fn start() -> Self {
        let (ask, asked) = channel::<Vec<isize>>();
        let answer = Arc::new(Mutex::new(None));
        let out = answer.clone();
        // ends when the sender is gone
        let _ = std::thread::Builder::new().name("tai-live-bar".into()).spawn(move || {
            unsafe { SetThreadDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2) };
            let items = BarItems::new().map_err(|e| log::warn!("live display: taskbar: {e}")).ok();
            while let Ok(bars) = asked.recv() {
                let Some(items) = &items else { continue };
                let new: Taken = bars.into_iter().filter_map(|b| Some((b, items.taken(b).ok()?))).collect();
                let mut old = out.lock();
                if old.as_ref() != Some(&new) {
                    *old = Some(new);
                    drop(old);
                    post(MSG_LOOK);
                }
            }
        });
        let now = Instant::now();
        Self { ask, answer, since: now, due: now }
    }

    /// Put what is known on the screens. False while the first answer is on its way.
    fn fill(&mut self, all: &mut [Screen]) -> bool {
        let now = Instant::now();
        if now >= self.due {
            self.due = now + BAR_EVERY;
            let _ = self.ask.send(all.iter().filter_map(|s| s.bar.as_ref()).map(|b| b.hwnd).collect());
        }
        let known = self.answer.lock();
        for b in all.iter_mut().filter_map(|s| s.bar.as_mut()) {
            b.taken = known.as_ref().and_then(|k| k.get(&b.hwnd)).cloned().unwrap_or_default();
        }
        known.is_some() || now - self.since > BAR_FIRST
    }
}

/// Where the mouse went down.
struct Drag {
    mouse: (i32, i32),
    window: (i32, i32),
    moving: bool,
}

/// What the picture shows: drawn again only when it changes.
#[derive(Clone, PartialEq)]
struct Look {
    rows: Rows,
    plate: Plate,
    bare: bool,
    dpi: u32,
    face: &'static str,
}

#[derive(Clone, PartialEq)]
enum Rows {
    Time([(&'static str, String); 2]),
    Word(&'static str),
}

struct Strip {
    h: HWND,
    shown: bool,
    locked: bool,
    pos: (i32, i32),
    size: (i32, i32),
    look: Option<Look>,
    drag: Option<Drag>,
}

pub(super) struct Displays {
    app: AppHandle,
    shared: Arc<Shared>,
    control: HWND,
    /// `Data`, see [`LiveState`].
    dir: PathBuf,
    places: LiveState,
    gdi: Gdi,
    strip: Option<Strip>,
    hook: Option<HWINEVENTHOOK>,
    bar: Option<BarWatch>,
    /// The last numbers: kept while there are no new ones.
    view: StripView,
}

fn cursor() -> (i32, i32) {
    let mut p = POINT::default();
    unsafe {
        let _ = GetCursorPos(&mut p);
    }
    (p.x, p.y)
}

impl Displays {
    fn new(app: AppHandle, control: HWND) -> Self {
        let shared = app.state::<AppState>().shared.clone();
        let dir = shared.data_dir.join("Data");
        let places = LiveState::load(&dir, crate::is_sandbox());
        Self { app, shared, control, dir, places, gdi: Gdi::new(), strip: None, hook: None, bar: None, view: StripView::Word(State::Idle) }
    }

    /// Everything that can have changed: the settings, the screens, what is in front, the numbers.
    fn look(&mut self) {
        let set = self.shared.config.read().live.clone();
        if set.strip != self.strip.is_some() {
            if set.strip {
                self.open();
            } else {
                self.close();
            }
        }
        let Some(s) = &mut self.strip else { return };
        if s.locked != set.locked {
            s.locked = set.locked;
            window::set_locked(s.h, set.locked);
        }
        if s.drag.as_ref().is_some_and(|d| d.moving) {
            return self.wait(self.until_next_second());
        }
        let mut all = screens();
        if matches!(self.places.strip.anchor, Anchor::Taskbar | Anchor::TaskbarLeft) {
            if !self.bar.get_or_insert_with(BarWatch::start).fill(&mut all) {
                return self.wait(100);
            }
        } else {
            self.bar = None;
        }
        let Some(screen) = screen_of(&all, &self.places.strip) else { return self.hide() };
        if hidden_on(&all, screen) {
            return self.hide();
        }
        self.numbers();
        if self.draw(screen, set.screen_line) {
            self.wait(self.until_next_second());
        } else {
            self.hide();
        }
    }

    fn front(&mut self) {
        if let Some(b) = &mut self.bar {
            b.due = b.due.min(Instant::now() + BAR_AFTER_FRONT);
        }
        self.look();
    }

    fn until_next_second(&self) -> u32 {
        // a little late: the tracker's own tick comes on the full second
        1030 - Local::now().timestamp_subsec_millis().min(999)
    }

    fn wait(&self, ms: u32) {
        unsafe { SetTimer(Some(self.control), TIMER, ms, None) };
    }

    fn open(&mut self) {
        match window::display(Kind::Strip) {
            Ok(h) => {
                self.strip = Some(Strip { h, shown: false, locked: false, pos: (0, 0), size: (0, 0), look: None, drag: None });
                let hook = unsafe {
                    SetWinEventHook(EVENT_SYSTEM_FOREGROUND, EVENT_SYSTEM_FOREGROUND, None, Some(front_changed), 0, 0, WINEVENT_OUTOFCONTEXT)
                };
                self.hook = Some(hook).filter(|h| !h.is_invalid());
            }
            Err(e) => log::error!("live display: {e}"),
        }
    }

    pub(super) fn close(&mut self) {
        unsafe {
            let _ = KillTimer(Some(self.control), TIMER);
            if let Some(h) = self.hook.take() {
                let _ = UnhookWinEvent(h);
            }
            self.bar = None;
            if let Some(s) = self.strip.take() {
                let _ = DestroyWindow(s.h);
            }
        }
    }

    /// Full screen, or the taskbar it lies on is away.
    fn hide(&mut self) {
        if let Some(s) = &mut self.strip {
            if s.shown {
                s.shown = false;
                unsafe {
                    let _ = ShowWindow(s.h, SW_HIDE);
                }
            }
        }
        self.wait(HIDDEN_MS);
    }

    fn numbers(&mut self) {
        let now = Local::now().naive_local();
        let now = now.with_nanosecond(0).unwrap_or(now);
        match self.shared.strip_view(now) {
            Ok(Some(v)) => self.view = v,
            Ok(None) => {}
            Err(e) => log::debug!("live display: {e:#}"),
        }
    }

    fn plate(&self, on_bar: bool) -> Plate {
        let (bar, apps) = light_themes();
        if on_bar {
            return if bar { LIGHT } else { DARK }.bare();
        }
        let light = match self.shared.config.read().general.theme {
            0 => true,
            1 => false,
            _ => apps,
        };
        if light {
            LIGHT
        } else {
            DARK
        }
    }

    /// False when there is no place for it: its taskbar has slid away.
    fn draw(&mut self, screen: &Screen, screen_line: bool) -> bool {
        let dpi = screen.dpi;
        let face = if lang().code().starts_with("zh") { "Microsoft YaHei UI" } else { "Segoe UI" };
        let font = Font { face, size: px(12, dpi), weight: 400 };
        let second = tr(if screen_line { "live.screen" } else { "live.today" });
        let labels = [tr("live.session"), second];
        let words = ["live.idle", "live.away", "live.paused", "live.error"].map(tr);
        let width = |g: &mut Gdi, s: &str| g.width(font, s);
        let label_w = labels.map(|s| width(&mut self.gdi, s));
        let word_w = words.map(|s| width(&mut self.gdi, s));
        let number_w = width(&mut self.gdi, "00:00:00");
        let size = (strip_width(dpi, &label_w, number_w, &word_w), px(STRIP_HEIGHT, dpi));
        let at = place(screen, &self.places.strip, size, Kind::Strip);
        if !at.visible {
            return false;
        }
        let rows = match self.view {
            StripView::Time { session, app_today, screen_today } => {
                Rows::Time([(labels[0], clock_text(session)), (labels[1], clock_text(if screen_line { screen_today } else { app_today }))])
            }
            StripView::Word(s) => Rows::Word(match s {
                State::Away => words[1],
                State::Paused => words[2],
                State::Error => words[3],
                _ => words[0],
            }),
        };
        let look = Look { rows, plate: self.plate(at.on_bar), bare: at.on_bar, dpi, face };
        let Some(s) = &mut self.strip else { return true };
        if s.look.as_ref() != Some(&look) || s.pos != at.pos || s.size != size {
            let mut c = Canvas::new(size.0, size.1);
            c.rect((0, 0, size.0, size.1), if look.bare { 0 } else { px(8, dpi) }, look.plate.bg, look.plate.alpha);
            let (pad, line) = (px(8, dpi), px(16, dpi));
            match &look.rows {
                Rows::Time(rows) => {
                    for ((label, number), top) in rows.iter().zip([px(4, dpi), px(20, dpi)]) {
                        self.gdi.text(&mut c, font, (pad, top), line, label, look.plate.grey);
                        let w = self.gdi.width(font, number);
                        self.gdi.text(&mut c, font, (size.0 - pad - w, top), line, number, look.plate.main);
                    }
                }
                Rows::Word(w) => {
                    let x = (size.0 - self.gdi.width(font, w)) / 2;
                    self.gdi.text(&mut c, font, (x, 0), size.1, w, look.plate.main);
                }
            }
            if let Err(e) = self.gdi.show(s.h, &c, at.pos) {
                log::debug!("live display: {e}");
                return true;
            }
            (s.pos, s.size, s.look) = (at.pos, size, Some(look));
        }
        let was = std::mem::replace(&mut s.shown, true);
        unsafe {
            if !was {
                let _ = ShowWindow(s.h, SW_SHOWNOACTIVATE);
            }
            // only against the taskbar: other windows that want to be on top may be there
            if !was || (at.on_bar && bar_above(s.h)) {
                let _ = SetWindowPos(s.h, Some(HWND_TOPMOST), 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
            }
        }
        true
    }

    // ---- mouse

    fn of(&mut self, h: HWND) -> Option<&mut Strip> {
        self.strip.as_mut().filter(|s| s.h == h)
    }

    fn press(&mut self, h: HWND) {
        if let Some(s) = self.of(h) {
            s.drag = Some(Drag { mouse: cursor(), window: s.pos, moving: false });
        }
    }

    fn drag(&mut self, h: HWND) {
        let Some(s) = self.of(h) else { return };
        let Some(d) = &mut s.drag else { return };
        let (x, y) = cursor();
        let (dx, dy) = (x - d.mouse.0, y - d.mouse.1);
        if !d.moving {
            let dpi = s.look.as_ref().map_or(96, |l| l.dpi);
            let (far_x, far_y) = unsafe { (GetSystemMetricsForDpi(SM_CXDRAG, dpi), GetSystemMetricsForDpi(SM_CYDRAG, dpi)) };
            if dx.abs() <= far_x && dy.abs() <= far_y {
                return;
            }
            d.moving = true;
        }
        s.pos = (d.window.0 + dx, d.window.1 + dy);
        unsafe {
            let _ = SetWindowPos(s.h, None, s.pos.0, s.pos.1, 0, 0, SWP_NOSIZE | SWP_NOACTIVATE | SWP_NOZORDER);
        }
    }

    /// The button is up: stay here.
    fn drop_at(&mut self, h: HWND) {
        let Some(s) = self.of(h) else { return };
        let Some(d) = s.drag.take() else { return };
        if !d.moving {
            return;
        }
        let (pos, size) = (s.pos, s.size);
        if let Some(screen) = screen_at(&screens(), pos, size) {
            self.save_place(spot_at(screen, pos, size, Kind::Strip));
        }
        self.look();
    }

    fn save_place(&mut self, spot: Spot) {
        self.places.strip = spot;
        if let Err(e) = self.places.save(&self.dir) {
            log::warn!("live display: place not saved: {e:#}");
        }
    }

    /// Something else took the mouse in the middle of a drag.
    fn put_back(&mut self, h: HWND) {
        let Some(s) = self.of(h) else { return };
        if s.drag.take().is_some_and(|d| d.moving) {
            self.look();
        }
    }

    fn open_tai(&mut self) {
        let h = self.app.clone();
        let _ = self.app.run_on_main_thread(move || crate::show_main_window(&h));
    }

    /// What the menu of a window needs: its owner, the display, and whether the second line is the screen time.
    fn menu_info(&mut self, h: HWND) -> Option<(HWND, Kind, bool)> {
        self.of(h)?;
        Some((self.control, Kind::Strip, self.shared.config.read().live.screen_line))
    }

    /// On its own thread: it writes the settings and tells the tray, which waits for the main thread.
    fn change(&mut self, patch: LivePatch) {
        let h = self.app.clone();
        std::thread::spawn(move || {
            if let Err(e) = crate::update_live(&h, &patch) {
                log::error!("live display: {e:#}");
            }
        });
    }
}

/// Something is full screen on the timer's screen.
fn hidden_on(all: &[Screen], screen: &Screen) -> bool {
    let mons: Vec<MonView> = all.iter().zip(top_windows(all)).map(|(s, top)| MonView { rect: s.rect, top }).collect();
    let (busy, presentation) = notify_state();
    let me = all.iter().position(|s| std::ptr::eq(s, screen)).unwrap_or(0);
    strip_hidden(&mons, me, busy, presentation)
}

//! Sorting by the category library: 整理未分类, the switch for new apps and websites, and taking it back
//! (`tai_core::sorter`, `tai_core::sort_log`).

use serde_json::json;
use tai_core::config::{Config, ReminderKind, Sorting};
use tai_core::sort_log::{BatchKind, InUse, ItemKind, SortBatch, Undone};
use tai_core::sorter::{self, Choice, Options, Pick, SortHint, SortPlan, Sorted, SortedBy};
use tauri::{AppHandle, Emitter, State};

use crate::diagnostics::ipc_err;
use crate::err::coded;
use crate::AppState;

type R<T> = Result<T, String>;

/// The page reads the categories and everything that depends on them again.
fn changed(app: &AppHandle) {
    let _ = app.emit(crate::CHANGED_EVENT, ());
    let _ = app.emit("tai://updated", ());
}

/// Change the settings of the sorting. `save_config` leaves them alone.
fn update(st: &AppState, change: impl FnOnce(&mut Sorting)) -> anyhow::Result<Sorting> {
    let _w = st.config_write.lock();
    let old = st.shared.config.read().clone();
    let mut new = old.sorting.clone();
    change(&mut new);
    if new != old.sorting {
        let config = Config { sorting: new.clone(), ..old.clone() };
        config.save(&st.config_path)?;
        let diff = config.switch_diff(&old);
        if !diff.is_empty() {
            log::info!("settings saved: {}", diff.join(", "));
        }
        st.shared.set_config(config);
    }
    Ok(new)
}

fn keep(s: &mut Sorting, choice: Choice) {
    (s.set, s.own, s.count_sites) = (choice.set, choice.own, choice.count_sites);
}

/// What the user has chosen last.
fn last(st: &AppState) -> Choice {
    let s = st.shared.config.read().sorting.clone();
    Choice { set: s.set, own: s.own, count_sites: s.count_sites }
}

#[tauri::command(async)]
pub fn sort_options() -> Options {
    sorter::options()
}

/// What 整理未分类 would do. Writes nothing.
#[tauri::command(async)]
pub fn sort_plan(st: State<AppState>, choice: Choice) -> R<SortPlan> {
    // A share that does not answer would hold up the list.
    let disks = tai_core::win::fixed_drives();
    let about = |path: &str| {
        if !path.get(..3).is_some_and(|p| disks.iter().any(|d| d.eq_ignore_ascii_case(p))) {
            return Default::default();
        }
        let a = tai_core::win::file_about(path);
        (a.product, a.company)
    };
    st.shared.db.sort_plan(&choice, about).map_err(ipc_err("sort_plan"))
}

/// What the library knows of the items without a category, for the category page.
#[tauri::command(async)]
pub fn sort_hints(st: State<AppState>) -> R<Vec<SortHint>> {
    st.shared.db.sort_hints(&last(&st)).map_err(ipc_err("sort_hints"))
}

#[tauri::command(async)]
pub fn sort_apply(app: AppHandle, st: State<AppState>, choice: Choice, picks: Vec<Pick>) -> R<Sorted> {
    let Some(_one) = crate::legacy::Importing::begin() else { return Err(coded("sort_apply", "busy", json!({}))) };
    let done = st.shared.db.sort_apply(&choice, &picks).map_err(ipc_err("sort_apply"))?;
    // Sorted already: only what is proposed the next time depends on it.
    if let Err(e) = update(&st, |s| keep(s, choice)) {
        log::warn!("sort_apply: save settings: {e:#}");
    }
    changed(&app);
    Ok(done)
}

/// The switch for new apps and websites. `choice`: None = as chosen last.
#[tauri::command(async)]
pub fn set_sorting(st: State<AppState>, enabled: bool, choice: Option<Choice>) -> R<Sorting> {
    update(&st, |s| {
        s.is_enabled = enabled;
        if let Some(c) = choice {
            keep(s, c);
        }
    })
    .map_err(ipc_err("set_sorting"))
}

/// The runs that can be taken back, newest first.
#[tauri::command(async)]
pub fn sort_batches(st: State<AppState>) -> R<Vec<SortBatch>> {
    st.shared.db.sort_batches().map_err(ipc_err("sort_batches"))
}

/// Take a run back. After that of the new apps and websites the switch is off.
#[tauri::command(async)]
pub fn sort_undo(app: AppHandle, st: State<AppState>, batch: i64) -> R<Undone> {
    let Some(_one) = crate::legacy::Importing::begin() else { return Err(coded("sort_undo", "busy", json!({}))) };
    let db = &st.shared.db;
    let kind = db.sort_batches().map_err(ipc_err("sort_undo"))?.into_iter().find(|b| b.id == batch).map(|b| b.kind);
    // First: a new app would be sorted again right away.
    if kind == Some(BatchKind::Auto) {
        update(&st, |s| s.is_enabled = false).map_err(ipc_err("sort_undo"))?;
    }
    // A category with a reminder stays, with the reminder.
    let reminders = st.shared.config.read().reminders.clone();
    let of = |k: ReminderKind| reminders.iter().filter(|r| r.kind == k).map(|r| r.target_id).collect();
    let in_use = InUse { app: of(ReminderKind::Category), site: of(ReminderKind::SiteCategory) };
    let done = db.undo_sort(batch, &in_use).map_err(ipc_err("sort_undo"))?;
    changed(&app);
    Ok(done)
}

/// Why Tai has put an app or website into its category; None when the user has.
#[tauri::command(async)]
pub fn sorted_by(st: State<AppState>, kind: ItemKind, id: i64) -> R<Option<SortedBy>> {
    st.shared.db.sorted_by(kind, id).map_err(ipc_err("sorted_by"))
}

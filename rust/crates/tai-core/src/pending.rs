//! Writing recorded time, and keeping what could not be written.
//!
//! A write can fail for a while: the disk is full, an I/O error, another program holds the file. The time waits here
//! then and is written later, in order. Kept in memory only: what still waits when Tai exits is lost (and logged).

use std::collections::VecDeque;
use std::time::{Duration, Instant};

use anyhow::Result;
use chrono::NaiveDateTime;
use rusqlite::ErrorCode;

use crate::diag::{clip, scrub_urls};
use crate::session::{Segment, TitleSpan};
use crate::tracker::Shared;

/// Recorded time on its way to the database.
#[derive(Debug, Clone, PartialEq)]
pub(crate) enum Write {
    App(Segment),
    /// Time of an app that is linked to the one in front.
    Link { process: String, start: NaiveDateTime, seconds: i64 },
    /// After the time of their apps, which limits them.
    Titles(Vec<TitleSpan>),
    Page { url: String, title: String, start: NaiveDateTime, seconds: i64 },
}

impl Write {
    /// For the log: no title and no full address.
    fn what(&self) -> String {
        match self {
            Write::App(s) => s.process.clone(),
            Write::Link { process, .. } => format!("link {process}"),
            Write::Titles(_) => "window titles".into(),
            Write::Page { url, .. } => format!("web {}", crate::url::domain(url)),
        }
    }

    /// Seconds of use that are lost without it.
    fn seconds(&self) -> i64 {
        match self {
            Write::App(s) => s.seconds,
            Write::Page { seconds, .. } => *seconds,
            Write::Link { .. } | Write::Titles(_) => 0,
        }
    }
}

/// The oldest go first when there are more.
const MAX_WAITING: usize = 5000;
/// Wait after the first, second, … failed try in a row.
const WAIT: [Duration; 3] = [Duration::from_secs(5), Duration::from_secs(30), Duration::from_secs(60)];
/// Failing for this long counts as an error the user should see.
const TELL_AFTER: Duration = Duration::from_secs(60);
/// A failure that goes on is logged again after this long.
const LOG_EVERY: Duration = Duration::from_secs(600);

#[derive(Debug, Default)]
pub(crate) struct Pending {
    queue: VecDeque<Write>,
    trouble: Option<Trouble>,
}

#[derive(Debug)]
struct Trouble {
    since: Instant,
    tries: usize,
    next: Instant,
    logged: Instant,
}

/// Whether the same write can work later. Not for errors that are about the data itself: such a write would hold up
/// all the others for good.
fn can_wait(e: &anyhow::Error) -> bool {
    let code = e.chain().find_map(|c| c.downcast_ref::<rusqlite::Error>()).and_then(|e| e.sqlite_error_code());
    code.is_some_and(|c| {
        !matches!(
            c,
            ErrorCode::ConstraintViolation
                | ErrorCode::TypeMismatch
                | ErrorCode::TooBig
                | ErrorCode::ParameterOutOfRange
                | ErrorCode::ApiMisuse
                | ErrorCode::NotFound
                | ErrorCode::Unknown
        )
    })
}

fn text(e: &anyhow::Error) -> String {
    clip(&scrub_urls(&format!("{e:#}")), 300)
}

impl Pending {
    /// Write what is in the queue, oldest first, up to the first write that has to wait. After a failure nothing is
    /// tried until the wait is over, unless `now_or_never`.
    fn drain(&mut self, now: Instant, now_or_never: bool, mut write: impl FnMut(&Write) -> Result<()>) {
        if !now_or_never && self.trouble.as_ref().is_some_and(|t| now < t.next) {
            return;
        }
        let mut written = 0;
        // Taken out first: a write that panics is lost, not tried again and again.
        while let Some(w) = self.queue.pop_front() {
            match write(&w) {
                Ok(()) => written += 1,
                Err(e) if can_wait(&e) => {
                    self.queue.push_front(w);
                    return self.failed(now, &e);
                }
                Err(e) => log::error!("record {}: {}", w.what(), text(&e)),
            }
        }
        if let Some(t) = self.trouble.take() {
            log::info!("the database can be written again after {} s: {written} record(s) caught up", now.duration_since(t.since).as_secs());
        }
    }

    fn failed(&mut self, now: Instant, e: &anyhow::Error) {
        let n = self.queue.len();
        let what = self.queue.front().map(Write::what).unwrap_or_default();
        let first = self.trouble.is_none();
        let t = self.trouble.get_or_insert(Trouble { since: now, tries: 0, next: now, logged: now });
        t.next = now + WAIT[t.tries.min(WAIT.len() - 1)];
        t.tries += 1;
        if first {
            log::error!("record {what}: {}; kept, trying again", text(e));
        } else if now.duration_since(t.logged) >= LOG_EVERY {
            t.logged = now;
            log::error!("still cannot write to the database ({} s, {n} record(s) wait): {}", now.duration_since(t.since).as_secs(), text(e));
        }
    }

    fn add(&mut self, writes: Vec<Write>) {
        self.queue.extend(writes);
        let over = self.queue.len().saturating_sub(MAX_WAITING);
        if over > 0 {
            let lost: i64 = self.queue.drain(..over).map(|w| w.seconds()).sum();
            log::error!("too much waits for the database: {over} record(s) dropped, {lost} s");
        }
    }
}

impl Shared {
    /// Write recorded time, after what still waits from before.
    pub(crate) fn write_time(&self, writes: Vec<Write>) {
        self.write_time_at(writes, Instant::now(), false);
    }

    /// The last chance before Tai exits.
    pub(crate) fn write_time_finally(&self) {
        self.write_time_at(Vec::new(), Instant::now(), true);
        let left = std::mem::take(&mut self.pending.lock().queue);
        if !left.is_empty() {
            log::error!("{} record(s) could not be written, {} s are lost", left.len(), left.iter().map(Write::seconds).sum::<i64>());
        }
    }

    pub(crate) fn write_time_at(&self, writes: Vec<Write>, now: Instant, now_or_never: bool) {
        // Held while writing: the tracker and the extension threads both get here, and the order must stay.
        let mut p = self.pending.lock();
        p.add(writes);
        p.drain(now, now_or_never, |w| self.write_one(w));
        *self.failing_since.lock() = p.trouble.as_ref().map(|t| t.since);
    }

    fn write_one(&self, w: &Write) -> Result<()> {
        let db = &self.db;
        match w {
            Write::App(s) => {
                // The app is not known when storing it failed as well.
                if !db.record_app_duration(&s.process, s.seconds, s.start)? && !s.process.is_empty() && s.seconds > 0 {
                    db.ensure_app(&s.process, "", &s.exe_path, "")?;
                    db.record_app_duration(&s.process, s.seconds, s.start)?;
                }
            }
            Write::Link { process, start, seconds } => {
                db.record_link_duration(process, *seconds, *start)?;
            }
            Write::Titles(spans) => db.record_title_spans(spans)?,
            Write::Page { url, title, start, seconds } => db.record_web_duration(url, title, *seconds, *start)?,
        }
        Ok(())
    }

    /// Something still has to be written. False while another thread is at it: a tick must not wait for that.
    pub(crate) fn has_pending(&self) -> bool {
        self.pending.try_lock().is_some_and(|p| !p.queue.is_empty())
    }

    /// Writing has failed for a while: what is recorded now may get lost.
    pub fn writes_failing(&self) -> bool {
        self.writes_failing_at(Instant::now())
    }

    pub(crate) fn writes_failing_at(&self, now: Instant) -> bool {
        self.failing_since.lock().is_some_and(|t| now.duration_since(t) >= TELL_AFTER)
    }
}

#[cfg(test)]
mod tests {
    use std::sync::Arc;

    use super::*;
    use crate::config::Config;
    use crate::db::Db;
    use crate::diag::testlog::capture;

    fn at(s: &str) -> NaiveDateTime {
        NaiveDateTime::parse_from_str(&format!("2026-01-05 {s}"), "%Y-%m-%d %H:%M:%S").unwrap()
    }

    fn shared() -> Arc<Shared> {
        Shared::new(Arc::new(Db::open_in_memory().unwrap()), std::env::temp_dir(), Config::default())
    }

    fn app(process: &str, start: &str, seconds: i64) -> Write {
        Write::App(Segment { process: process.into(), exe_path: format!(r"C:\{process}.exe"), start: at(start), seconds })
    }

    fn page(url: &str, start: &str, seconds: i64) -> Write {
        Write::Page { url: url.into(), title: "Secret title".into(), start: at(start), seconds }
    }

    fn read_only(s: &Shared, on: bool) {
        s.db.conn().pragma_update(None, "query_only", on).unwrap();
    }

    fn day(s: &Shared) -> (i64, i64) {
        let d = at("00:00:00").date();
        (s.db.total_seconds(d, d).unwrap(), s.db.web_totals(d, d).unwrap().0)
    }

    #[test]
    fn what_fails_is_written_later_and_once() {
        let s = shared();
        let t0 = Instant::now();
        let after = |secs: u64| t0 + Duration::from_secs(secs);
        s.write_time_at(vec![app("code", "10:00:00", 60)], t0, false);
        assert_eq!(day(&s), (60, 0), "an app nobody stored before is stored now");
        assert!(!s.has_pending());

        read_only(&s, true);
        let logs = capture(|| {
            s.write_time_at(vec![app("code", "10:01:00", 60), page("https://mail.example.com/secret?x=1", "10:01:00", 30)], after(60), false);
            s.write_time_at(vec![app("term", "10:02:00", 60)], after(61), false);
            s.write_time_at(vec![], after(66), false);
        });
        assert_eq!(day(&s), (60, 0));
        assert_eq!(logs.len(), 1, "{logs:?}");
        assert!(logs[0].starts_with("ERROR record code: ") && logs[0].ends_with("kept, trying again"), "{logs:?}");
        assert!(!s.writes_failing_at(after(100)));
        assert!(s.writes_failing_at(after(120)));

        read_only(&s, false);
        let logs = capture(|| s.write_time_at(vec![], after(90), false));
        assert!(logs.is_empty() && s.has_pending(), "the second try failed at 66 s: nothing before 96 s");
        let logs = capture(|| s.write_time_at(vec![], after(96), false));
        assert_eq!(logs, ["INFO the database can be written again after 36 s: 3 record(s) caught up"]);
        assert_eq!(day(&s), (180, 30));
        assert!(!s.has_pending() && !s.writes_failing_at(after(1000)));
        s.write_time_at(vec![], after(200), false);
        assert_eq!(day(&s), (180, 30), "nothing twice");
    }

    #[test]
    fn a_full_disk_loses_nothing() {
        let dir = tempfile::tempdir().unwrap();
        let s = Shared::new(Arc::new(Db::open(&dir.path().join("data.db")).unwrap()), dir.path().into(), Config::default());
        let t0 = Instant::now();
        let limit = |n: i64| s.db.conn().query_row(&format!("PRAGMA max_page_count={n}"), [], |r| r.get::<_, i64>(0)).unwrap();
        let used: i64 = s.db.conn().query_row("PRAGMA page_count", [], |r| r.get(0)).unwrap();
        limit(used);
        for i in 0..200u64 {
            let url = format!("https://example.com/{i}/{}", "x".repeat(400));
            s.write_time_at(vec![page(&url, "10:00:00", 1)], t0 + Duration::from_secs(i * 60), false);
        }
        assert!(s.has_pending(), "the disk is full");
        assert!(day(&s).1 < 200);
        limit(1_000_000);
        s.write_time_at(vec![], t0 + Duration::from_secs(20_000), false);
        assert_eq!(day(&s).1, 200);
    }

    /// A write the database refuses for its content does not hold up the others.
    #[test]
    fn bad_data_is_dropped() {
        let s = shared();
        s.db.ensure_app("bad", "", "", "").unwrap();
        s.db.conn()
            .execute_batch("CREATE TRIGGER t BEFORE INSERT ON HoursLogModels WHEN NEW.AppModelID=1 BEGIN SELECT RAISE(ABORT, 'no'); END")
            .unwrap();
        let logs = capture(|| s.write_time(vec![app("bad", "10:00:00", 60), app("good", "10:00:00", 60)]));
        assert_eq!(day(&s).0, 60);
        assert!(!s.has_pending());
        assert_eq!(logs.len(), 1, "{logs:?}");
        assert!(logs[0].starts_with("ERROR record bad: no") && !logs[0].contains("kept"), "{logs:?}");
    }

    #[test]
    fn a_write_that_panics_does_not_come_back() {
        let mut p = Pending::default();
        p.add(vec![app("bad", "10:00:00", 60), app("good", "10:00:00", 60)]);
        let mut seen = Vec::new();
        let mut write = |w: &Write| {
            assert_ne!(w.what(), "bad");
            seen.push(w.what());
            Ok(())
        };
        let now = Instant::now();
        assert!(std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| p.drain(now, false, &mut write))).is_err());
        p.drain(now, false, &mut write);
        assert_eq!(seen, ["good"]);
    }

    #[test]
    fn the_last_chance_and_the_limit() {
        let s = shared();
        let t0 = Instant::now();
        read_only(&s, true);
        s.write_time_at(vec![app("code", "10:00:00", 60)], t0, false);
        read_only(&s, false);
        s.write_time_finally();
        assert_eq!(day(&s).0, 60, "tried at once, whatever the wait");

        read_only(&s, true);
        s.write_time_at(vec![app("code", "10:01:00", 7), page("https://a.com/", "10:01:00", 5)], t0, false);
        let logs = capture(|| s.write_time_finally());
        assert_eq!(logs, ["ERROR 2 record(s) could not be written, 12 s are lost"]);
        assert!(!s.has_pending());

        let logs = capture(|| s.write_time_at((0..MAX_WAITING + 2).map(|_| app("code", "10:02:00", 1)).collect(), t0 + Duration::from_secs(3600), false));
        assert_eq!(logs[0], "ERROR too much waits for the database: 2 record(s) dropped, 2 s");
        read_only(&s, false);
        s.write_time_finally();
        assert_eq!(day(&s).0, 60 + MAX_WAITING as i64);
    }
}

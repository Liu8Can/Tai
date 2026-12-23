//! Which app a process name belongs to.
//!
//! Windows ignores case in file names, so names that differ only by case mean one app (#440). An app that was merged
//! into another one ([`crate::app_merge`]) leaves its name in `AppAliasModels`, where it leads to that one.
//!
//! The order, first hit wins: a name merged away, an app with this name, the same two without case. Merged names go
//! first because 1.x, which does not know them, makes the row again when it is used in between. What is written
//! exactly like this goes before what differs by case, so the merged name `code` does not take over the app `Code`.

use std::collections::HashMap;
use std::sync::atomic::Ordering;

use anyhow::Result;
use rusqlite::{Connection, OptionalExtension};

use crate::db::Db;

/// Whether two process names mean the same file.
pub fn same_name(a: &str, b: &str) -> bool {
    a == b || a.to_lowercase() == b.to_lowercase()
}

/// All names of a database, for looking up many of them.
#[derive(Debug, Default)]
pub(crate) struct Names {
    /// `(id, name)` of every app that has a name, by id.
    pub rows: Vec<(i64, String)>,
    /// `(name, id)` of the names merged into an app that is still there, oldest first.
    pub aliases: Vec<(String, i64)>,
    exact: HashMap<String, i64>,
    lower: HashMap<String, i64>,
}

impl Names {
    pub fn load(c: &Connection) -> rusqlite::Result<Self> {
        let mut out = Self {
            rows: c
                .prepare_cached("SELECT ID, Name FROM AppModels WHERE ID>0 AND COALESCE(Name,'')<>'' ORDER BY ID")?
                .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?
                .collect::<rusqlite::Result<_>>()?,
            aliases: c
                .prepare_cached("SELECT l.Name, l.AppID FROM AppAliasModels l JOIN AppModels a ON a.ID=l.AppID WHERE l.Name<>'' ORDER BY l.ID")?
                .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?
                .collect::<rusqlite::Result<_>>()?,
            ..Self::default()
        };
        for (name, id) in out.aliases.iter().map(|(n, id)| (n, id)).chain(out.rows.iter().map(|(id, n)| (n, id))) {
            out.exact.entry(name.clone()).or_insert(*id);
            out.lower.entry(name.to_lowercase()).or_insert(*id);
        }
        Ok(out)
    }

    pub fn find(&self, name: &str) -> Option<i64> {
        self.exact.get(name).or_else(|| self.lower.get(&name.to_lowercase())).copied()
    }

    /// The name of the app with this id.
    pub fn of(&self, id: i64) -> Option<&str> {
        self.rows.binary_search_by_key(&id, |r| r.0).ok().map(|i| self.rows[i].1.as_str())
    }

    /// Who is meant by `name`, also when no such app is stored.
    pub fn who(&self, name: &str) -> Who {
        self.find(name).map_or_else(|| Who::Name(name.to_lowercase()), Who::App)
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub(crate) enum Who {
    App(i64),
    /// In lower case.
    Name(String),
}

/// The app `name` belongs to. All recording and importing goes through this.
pub(crate) fn find_app(c: &Connection, name: &str) -> rusqlite::Result<Option<i64>> {
    let exact: Option<i64> = c
        .prepare_cached(
            "SELECT COALESCE((SELECT l.AppID FROM AppAliasModels l JOIN AppModels a ON a.ID=l.AppID WHERE l.Name=?1),
                             (SELECT MIN(ID) FROM AppModels WHERE Name=?1))",
        )?
        .query_row([name], |r| r.get(0))?;
    match exact {
        None if !name.is_empty() => Ok(Names::load(c)?.find(name)),
        found => Ok(found),
    }
}

/// `((stats_gen, epoch), process name -> what [`Db::leads_to`] said)`.
pub(crate) type LeadsMemo = ((u64, u64), HashMap<String, Option<(String, String)>>);

impl Db {
    /// Name and path of the app that gets the time of `process` when it was merged into another one; None when it has
    /// an app of its own or none yet. Remembered until an app row changes, as the tracker asks every second.
    pub fn leads_to(&self, process: &str) -> Option<(String, String)> {
        // Whoever changes an app row does it, and says so, with the connection locked.
        let state = || (self.stats_gen.load(Ordering::Relaxed), self.epoch.load(Ordering::Relaxed));
        {
            let memo = self.leads.lock();
            if memo.0 == state() {
                if let Some(v) = memo.1.get(process) {
                    return v.clone();
                }
            }
        }
        let c = self.conn();
        let now = state();
        let found = (|| -> Result<Option<(String, String)>> {
            let Some(id) = find_app(&c, process)? else { return Ok(None) };
            let row: Option<(String, String)> = c
                .query_row("SELECT COALESCE(Name,''), COALESCE(File,'') FROM AppModels WHERE ID=?1", [id], |r| Ok((r.get(0)?, r.get(1)?)))
                .optional()?;
            Ok(row.filter(|r| !same_name(&r.0, process)))
        })();
        match found {
            Ok(v) => {
                let mut memo = self.leads.lock();
                if memo.0 != now {
                    *memo = (now, HashMap::new());
                }
                memo.1.insert(process.to_string(), v.clone());
                v
            }
            Err(e) => {
                log::debug!("which app is {process}: {e:#}");
                None
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn db(rows: &[(i64, &str)], aliases: &[(&str, i64)]) -> Db {
        let db = Db::open_in_memory().unwrap();
        for (id, name) in rows {
            db.conn().execute("INSERT INTO AppModels (ID, Name, File) VALUES (?1, ?2, 'C:\\'||?2||'.exe')", rusqlite::params![id, name]).unwrap();
        }
        for (name, id) in aliases {
            db.conn().execute("INSERT INTO AppAliasModels (Name, AppID) VALUES (?1, ?2)", rusqlite::params![name, id]).unwrap();
        }
        db
    }

    fn name(db: &Db, id: i64) -> String {
        db.app_by_id(id).unwrap().unwrap().name
    }

    #[test]
    fn the_order_of_the_lookup() {
        let db = db(&[(1, "Foo"), (2, "Code"), (3, "telegram"), (4, "tg"), (5, "ÄPFEL"), (6, "chrome"), (7, "chrome")], &[("code", 1), ("tg", 3), ("gone", 99)]);
        let c = db.conn();
        for (name, want) in [
            ("code", Some(1)),     // merged into Foo
            ("Code", Some(2)),     // an app of its own
            ("CODE", Some(1)),     // neither: the merged name goes first
            ("tg", Some(3)),       // 1.x made the row again
            ("TG", Some(3)),
            ("Telegram", Some(3)),
            ("äpfel", Some(5)),    // letters outside of ASCII
            ("chrome", Some(6)),   // the first of two
            ("gone", None),        // its app is not there any more
            ("other", None),
            ("", None),
        ] {
            assert_eq!(find_app(&c, name).unwrap(), want, "{name}");
            assert_eq!(Names::load(&c).unwrap().find(name), want, "{name}");
        }
        let names = Names::load(&c).unwrap();
        assert_eq!((names.of(3), names.of(99)), (Some("telegram"), None));
        assert_eq!((names.who("TG"), names.who("Other")), (Who::App(3), Who::Name("other".into())));
    }

    /// 1.x looks names up exactly: it must find the app under the name Windows gives.
    #[test]
    fn the_row_takes_the_name_of_the_process() {
        let db = db(&[(1, "telegram")], &[]);
        db.set_app_alias(1, "TG").unwrap();
        let a = db.ensure_app("Telegram", "d", "f", "i").unwrap();
        assert_eq!((a.id, a.name.as_str(), a.alias.as_str(), a.file.as_str()), (1, "Telegram", "TG", r"C:\telegram.exe"));
        assert_eq!((name(&db, 1), db.all_apps().unwrap().len()), ("Telegram".into(), 1));
        // what is recorded finds it whatever the case, and does not rename it
        let at = crate::db::parse_dt("2026-01-05 10:00:00").unwrap();
        assert!(db.record_app_duration("TELEGRAM", 60, at).unwrap() && db.record_link_duration("telegram", 30, at).unwrap());
        assert_eq!(db.live_totals("telegraM", at.date()).unwrap(), Some((60, 60)));
        assert_eq!(name(&db, 1), "Telegram");
        // two rows from before: each keeps its own
        db.conn().execute("INSERT INTO AppModels (ID, Name) VALUES (2, 'telegram')", []).unwrap();
        assert_eq!(db.ensure_app("telegram", "", "", "").unwrap().id, 2);
        assert_eq!((name(&db, 1), name(&db, 2)), ("Telegram".into(), "telegram".into()));
    }

    #[test]
    fn leads_to_only_another_app() {
        let db = db(&[(1, "Telegram")], &[("tg", 1), ("telegram", 1)]);
        let to = Some(("Telegram".to_string(), r"C:\Telegram.exe".to_string()));
        assert_eq!((db.leads_to("tg"), db.leads_to("TG")), (to.clone(), to.clone()));
        assert_eq!((db.leads_to("Telegram"), db.leads_to("telegram"), db.leads_to("new")), (None, None, None));
        // remembered until an app row changes
        db.conn().execute_batch("UPDATE AppModels SET File='x'").unwrap();
        assert_eq!(db.leads_to("tg"), to);
        db.set_app_meta(1, "", "y", "").unwrap();
        assert_eq!(db.leads_to("tg"), Some(("Telegram".into(), "y".into())));
        assert_eq!(db.leads_to("new"), None);
        db.conn().execute_batch("INSERT INTO AppAliasModels (Name, AppID) VALUES ('new', 1)").unwrap();
        assert_eq!(db.leads_to("new"), None);
        db.ensure_app("other", "", "", "").unwrap();
        assert_eq!(db.leads_to("new"), Some(("Telegram".into(), "y".into())));
        db.replace_with_empty().unwrap();
        assert_eq!(db.leads_to("tg"), None);
    }
}

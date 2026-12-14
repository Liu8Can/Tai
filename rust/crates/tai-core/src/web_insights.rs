//! Website insights from browser-extension data (owned by the backend-web agent).
//!
//! Frontend contract: `app/src/lib/insights.ts` (web section). Ranges are inclusive local
//! dates; browse-log rows are keyed by the clock hour they fall in (`LogTime`), so every
//! aggregation below works on those hour buckets. A "visit" is one browse-log row.

use std::collections::HashMap;

use anyhow::Result;
use chrono::{Datelike, Duration, NaiveDate, Timelike};
use rusqlite::{params, Row};
use serde::{Deserialize, Serialize};

use crate::db::{fmt_dt, parse_dt, Db};
use crate::models::*;

fn ds(d: NaiveDate) -> String {
    fmt_dt(d.and_hms_opt(0, 0, 0).expect("midnight"))
}
fn de(d: NaiveDate) -> String {
    fmt_dt(d.and_hms_opt(23, 59, 59).expect("eod"))
}

/// Process names (lowercase, without `.exe`) treated as web browsers for [`Db::web_coverage`].
pub const BROWSER_PROCESSES: &[&str] = &[
    "msedge",
    "chrome",
    "firefox",
    "brave",
    "opera",
    "vivaldi",
    "iexplore",
    "360se",
    "360chrome",
    "qqbrowser",
    "sogouexplorer",
    "2345explorer",
    "liebao",
    "maxthon",
    "arc",
    "zen",
    "floorp",
    "waterfox",
    "librewolf",
    "thorium",
    "chromium",
    "360chromex",
    "quark",
    "slbrowser",
    "twinkstar",
    "whale",
    "ucbrowser",
    "duckduckgo",
];

/// Whether a process name (any case, with or without `.exe`) is a known browser.
pub fn is_browser_process(name: &str) -> bool {
    let n = name.trim().to_ascii_lowercase();
    let n = n.strip_suffix(".exe").unwrap_or(&n);
    BROWSER_PROCESSES.contains(&n)
}

/// Visit-duration buckets `(label, min inclusive, max exclusive)`, in contract order.
pub const DURATION_BUCKETS: [(&str, i64, Option<i64>); 7] = [
    ("<10s", 0, Some(10)),
    ("10-30s", 10, Some(30)),
    ("30s-1m", 30, Some(60)),
    ("1-3m", 60, Some(180)),
    ("3-10m", 180, Some(600)),
    ("10-30m", 600, Some(1800)),
    (">=30m", 1800, None),
];

/// 7*24 punchcard cell. `weekday` 0 = Monday … 6 = Sunday.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct WebPunchCell {
    pub weekday: u32,
    pub hour: u32,
    pub seconds: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct WebHour {
    pub hour: u32,
    pub visits: i64,
    pub seconds: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct DurationBucket {
    pub label: String,
    pub min_sec: i64,
    pub max_sec: Option<i64>,
    pub count: i64,
    pub seconds: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct TopPage {
    pub url: String,
    pub title: String,
    pub site_id: i64,
    pub domain: String,
    pub site_icon: String,
    pub seconds: i64,
    pub visits: i64,
    /// `yyyy-MM-dd HH:mm:ss` (start of the hour bucket of the latest visit).
    pub last_visit: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct BrowserUsage {
    pub name: String,
    pub app: Option<App>,
    pub seconds: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct WebCoverage {
    pub browser_seconds: i64,
    pub web_seconds: i64,
    pub browsers: Vec<BrowserUsage>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SiteTrend {
    pub site: WebSite,
    pub total: i64,
    /// One value per day of the range (zero-filled).
    pub series: Vec<i64>,
}

fn row_app(r: &Row, at: usize) -> rusqlite::Result<App> {
    Ok(App {
        id: r.get(at)?,
        name: r.get::<_, Option<String>>(at + 1)?.unwrap_or_default(),
        alias: r.get::<_, Option<String>>(at + 2)?.unwrap_or_default(),
        description: r.get::<_, Option<String>>(at + 3)?.unwrap_or_default(),
        file: r.get::<_, Option<String>>(at + 4)?.unwrap_or_default(),
        category_id: r.get::<_, Option<i64>>(at + 5)?.unwrap_or_default(),
        icon_file: r.get::<_, Option<String>>(at + 6)?.unwrap_or_default(),
        total_time: r.get::<_, Option<i64>>(at + 7)?.unwrap_or_default(),
    })
}

/// One "visit" = one (page, clock hour) pair with > 0 seconds. Legacy C# databases can hold
/// several rows for the same (UrlId, LogTime) (its find-or-insert ran unsynchronised on the
/// thread pool) and 0-second rows; merging/dropping them here keeps visit counts honest while
/// seconds still match `web_totals`/`site_usage`. Binds `?1`/`?2` = range bounds.
const VISITS: &str = "SELECT UrlId, LogTime, MAX(SiteId) SiteId, SUM(COALESCE(Duration,0)) secs
     FROM WebBrowseLogModels WHERE LogTime>=?1 AND LogTime<=?2
     GROUP BY UrlId, LogTime HAVING SUM(COALESCE(Duration,0)) > 0";

fn day_count(start: NaiveDate, end: NaiveDate) -> usize {
    if end < start {
        0
    } else {
        (end - start).num_days() as usize + 1
    }
}

impl Db {
    /// `(LogTime, seconds, visits)` per hour bucket in range (see [`VISITS`]).
    fn web_hour_buckets(&self, start: NaiveDate, end: NaiveDate) -> Result<Vec<(chrono::NaiveDateTime, i64, i64)>> {
        let c = self.conn();
        // Same result as `SELECT LogTime, SUM(secs), COUNT(*) FROM ({VISITS}) GROUP BY LogTime` but in one
        // pass over the covering time index (2-3x faster on years of data): durations are never negative
        // (the writer drops `seconds <= 0` and C# never wrote negatives), so a (page, hour) group has
        // > 0 seconds exactly when one of its rows does.
        let mut s = c.prepare(
            "SELECT LogTime, SUM(COALESCE(Duration,0)), COUNT(DISTINCT CASE WHEN Duration > 0 THEN UrlId END)
             FROM WebBrowseLogModels WHERE LogTime>=?1 AND LogTime<=?2
             GROUP BY LogTime HAVING SUM(COALESCE(Duration,0)) > 0",
        )?;
        let mut rows = s.query(params![ds(start), de(end)])?;
        let mut out = Vec::new();
        while let Some(r) = rows.next()? {
            let t: Option<String> = r.get(0)?;
            if let Some(dt) = t.as_deref().and_then(parse_dt) {
                out.push((dt, r.get(1)?, r.get(2)?));
            }
        }
        Ok(out)
    }

    /// 24 entries (hour of day), zero-filled: visit rows and seconds starting in each hour.
    pub fn web_hours(&self, start: NaiveDate, end: NaiveDate) -> Result<Vec<WebHour>> {
        let mut out: Vec<WebHour> = (0..24).map(|hour| WebHour { hour, visits: 0, seconds: 0 }).collect();
        for (dt, secs, n) in self.web_hour_buckets(start, end)? {
            let h = &mut out[dt.hour() as usize];
            h.seconds += secs;
            h.visits += n;
        }
        Ok(out)
    }

    /// Visit rows grouped into the 7 fixed [`DURATION_BUCKETS`].
    pub fn web_duration_histogram(&self, start: NaiveDate, end: NaiveDate) -> Result<Vec<DurationBucket>> {
        let mut out: Vec<DurationBucket> = DURATION_BUCKETS
            .iter()
            .map(|(label, min_sec, max_sec)| DurationBucket {
                label: (*label).to_string(),
                min_sec: *min_sec,
                max_sec: *max_sec,
                count: 0,
                seconds: 0,
            })
            .collect();
        let c = self.conn();
        let mut s = c.prepare(&format!("SELECT secs, COUNT(*) FROM ({VISITS}) GROUP BY secs"))?;
        let mut rows = s.query(params![ds(start), de(end)])?;
        while let Some(r) = rows.next()? {
            let dur: i64 = r.get::<_, i64>(0)?.max(0);
            let n: i64 = r.get(1)?;
            let idx = DURATION_BUCKETS.iter().position(|(_, _, max)| max.is_none_or(|m| dur < m)).unwrap_or(6);
            out[idx].count += n;
            out[idx].seconds += dur * n;
        }
        Ok(out)
    }

    /// Pages (URLs) with the most seconds in range.
    pub fn top_pages(&self, start: NaiveDate, end: NaiveDate, limit: usize) -> Result<Vec<TopPage>> {
        let c = self.conn();
        // Two phases instead of aggregating every (page, hour) visit of the range (see [`VISITS`]):
        // 1. seconds per page from the covering time index; keep pages whose seconds reach the
        //    `limit`-th largest (ties kept so the `last` tie-break below still sees them);
        // 2. site / visits / last visit only for those candidates via `idx_weblog_url_time`.
        // Equivalent to the VISITS-based query because durations are never negative and a URL
        // always maps to one site (same domain).
        let mut s = c.prepare(
            "WITH sums AS (
               SELECT UrlId, SUM(COALESCE(Duration,0)) secs FROM WebBrowseLogModels
               WHERE LogTime>=?1 AND LogTime<=?2 GROUP BY UrlId HAVING SUM(COALESCE(Duration,0)) > 0),
             t AS (
               SELECT l.UrlId, MAX(l.SiteId) site, s.secs, COUNT(DISTINCT l.LogTime) visits, MAX(l.LogTime) last
               FROM sums s JOIN WebBrowseLogModels l
                 ON l.UrlId=s.UrlId AND l.LogTime>=?1 AND l.LogTime<=?2 AND l.Duration > 0
               WHERE s.secs >= COALESCE((SELECT secs FROM sums ORDER BY secs DESC LIMIT 1 OFFSET ?3 - 1), 0)
               GROUP BY l.UrlId)
             SELECT u.Url, u.Title, t.site, s.Domain, s.IconFile, u.IconFile, t.secs, t.visits, t.last FROM t
             JOIN WebUrlModels u ON u.ID=t.UrlId
             LEFT JOIN WebSiteModels s ON s.ID=t.site
             ORDER BY t.secs DESC, t.last DESC, t.UrlId LIMIT ?3",
        )?;
        let v = s
            .query_map(params![ds(start), de(end), limit as i64], |r| {
                let site_icon = r.get::<_, Option<String>>(4)?.unwrap_or_default();
                let url_icon = r.get::<_, Option<String>>(5)?.unwrap_or_default();
                Ok(TopPage {
                    url: r.get::<_, Option<String>>(0)?.unwrap_or_default(),
                    title: r.get::<_, Option<String>>(1)?.unwrap_or_default(),
                    site_id: r.get::<_, Option<i64>>(2)?.unwrap_or_default(),
                    domain: r.get::<_, Option<String>>(3)?.unwrap_or_default(),
                    site_icon: if site_icon.is_empty() { url_icon } else { site_icon },
                    seconds: r.get::<_, Option<i64>>(6)?.unwrap_or_default(),
                    visits: r.get(7)?,
                    last_visit: r.get::<_, Option<String>>(8)?.unwrap_or_default(),
                })
            })?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        Ok(v)
    }

    /// Foreground time of known browser processes vs time recorded by the extension.
    pub fn web_coverage(&self, start: NaiveDate, end: NaiveDate) -> Result<WebCoverage> {
        let c = self.conn();
        // Only the seconds are needed; `web_totals` also counts distinct sites/pages (2 temp b-trees).
        let web_seconds: i64 = c.query_row(
            "SELECT COALESCE(SUM(Duration),0) FROM WebBrowseLogModels WHERE LogTime>=?1 AND LogTime<=?2",
            params![ds(start), de(end)],
            |r| r.get(0),
        )?;
        // Hour rows (merged per app-hour like every other hour-level query) so a browser's
        // foreground time is measured on the same clock-hour grid as the extension's rows.
        let mut s = c.prepare(&format!(
            "SELECT {cols}, t.secs FROM (
               SELECT AppModelID, SUM(Time) secs FROM ({hours}) GROUP BY AppModelID) t
             JOIN AppModels a ON a.ID=t.AppModelID
             WHERE t.secs > 0 ORDER BY t.secs DESC, a.ID",
            cols = crate::store::app_cols("a"),
            hours = crate::store::merged_hours("AND AppModelID <> 0")
        ))?;
        let apps = s
            .query_map(params![ds(start), de(end)], |r| Ok((row_app(r, 0)?, r.get::<_, i64>(8)?)))?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        let browsers: Vec<BrowserUsage> = apps
            .into_iter()
            .filter(|(a, _)| is_browser_process(&a.name))
            .map(|(a, seconds)| BrowserUsage { name: a.name.clone(), app: Some(a), seconds })
            .collect();
        Ok(WebCoverage { browser_seconds: browsers.iter().map(|b| b.seconds).sum(), web_seconds, browsers })
    }

    /// Top `top` sites in range with a zero-filled daily series aligned to the range days.
    pub fn site_trends(&self, start: NaiveDate, end: NaiveDate, top: usize) -> Result<Vec<SiteTrend>> {
        let days = day_count(start, end);
        if days == 0 || top == 0 {
            return Ok(Vec::new());
        }
        let sites = self.site_usage(start, end, Some(top), 0)?;
        if sites.is_empty() {
            return Ok(Vec::new());
        }
        let ids = sites.iter().map(|s| s.site.id.to_string()).collect::<Vec<_>>().join(",");
        let mut series: HashMap<i64, Vec<i64>> = sites.iter().map(|s| (s.site.id, vec![0; days])).collect();
        {
            let c = self.conn();
            let mut s = c.prepare(&format!(
                "SELECT SiteId, LogTime, SUM(Duration) FROM WebBrowseLogModels
                 WHERE LogTime>=?1 AND LogTime<=?2 AND SiteId IN ({ids}) GROUP BY SiteId, LogTime"
            ))?;
            let mut rows = s.query(params![ds(start), de(end)])?;
            // Rows come ordered by (SiteId, LogTime): up to 24 consecutive rows share a day, so
            // reuse the day index while the stored date prefix repeats (a year of top-26 sites is
            // ~13k rows; parsing each one dominated this query).
            let mut cached: Option<(String, Option<usize>)> = None;
            while let Some(r) = rows.next()? {
                let site: i64 = r.get(0)?;
                let t: String = r.get::<_, Option<String>>(1)?.unwrap_or_default();
                let secs: i64 = r.get::<_, Option<i64>>(2)?.unwrap_or_default();
                let prefix = t.get(..10).unwrap_or(&t);
                if cached.as_ref().is_none_or(|(p, _)| p != prefix) {
                    let i = parse_dt(&t).map(|dt| (dt.date() - start).num_days());
                    let i = i.and_then(|i| usize::try_from(i).ok()).filter(|&i| i < days);
                    cached = Some((prefix.to_string(), i));
                }
                if let (Some(v), Some((_, Some(i)))) = (series.get_mut(&site), &cached) {
                    v[*i] += secs;
                }
            }
        }
        Ok(sites
            .into_iter()
            .map(|s| SiteTrend { series: series.remove(&s.site.id).unwrap_or_default(), total: s.seconds, site: s.site })
            .collect())
    }

    /// 168 cells (weekday × hour, Monday first), zero-filled browse seconds.
    pub fn web_punchcard(&self, start: NaiveDate, end: NaiveDate) -> Result<Vec<WebPunchCell>> {
        let mut out: Vec<WebPunchCell> = (0..7)
            .flat_map(|weekday| (0..24).map(move |hour| WebPunchCell { weekday, hour, seconds: 0 }))
            .collect();
        for (dt, secs, _) in self.web_hour_buckets(start, end)? {
            let i = dt.weekday().num_days_from_monday() as usize * 24 + dt.hour() as usize;
            out[i].seconds += secs;
        }
        Ok(out)
    }
}

/// Days of an inclusive range (helper for callers aligning [`SiteTrend::series`]).
pub fn range_days(start: NaiveDate, end: NaiveDate) -> Vec<NaiveDate> {
    (0..day_count(start, end) as i64).map(|i| start + Duration::days(i)).collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::NaiveDateTime;

    fn dt(s: &str) -> NaiveDateTime {
        NaiveDateTime::parse_from_str(s, "%Y-%m-%d %H:%M:%S").unwrap()
    }
    fn d(y: i32, m: u32, day: u32) -> NaiveDate {
        NaiveDate::from_ymd_opt(y, m, day).unwrap()
    }

    /// 2026-01-05 is a Monday.
    fn sample() -> Db {
        let db = Db::open_in_memory().unwrap();
        db.record_web_duration("https://github.com/a", "Repo A", 5400, dt("2026-01-05 10:30:00")).unwrap();
        db.record_web_duration("https://github.com/b", "Repo B", 60, dt("2026-01-05 10:40:00")).unwrap();
        db.record_web_duration("https://docs.rs/x", "X docs", 5, dt("2026-01-05 12:00:00")).unwrap();
        db.record_web_duration("https://docs.rs/x", "X docs", 20, dt("2026-01-07 23:10:00")).unwrap();
        db.record_web_duration("https://news.example.com/1", "News", 700, dt("2026-01-11 08:00:00")).unwrap();
        // Outside the default ranges used below.
        db.record_web_duration("https://github.com/a", "Repo A", 999, dt("2026-01-12 09:00:00")).unwrap();
        db
    }

    #[test]
    fn hours_are_zero_filled_and_aggregated() {
        let db = sample();
        let h = db.web_hours(d(2026, 1, 5), d(2026, 1, 11)).unwrap();
        assert_eq!(h.len(), 24);
        assert!(h.iter().enumerate().all(|(i, x)| x.hour as usize == i));
        assert_eq!(h[10], WebHour { hour: 10, visits: 2, seconds: 1860 });
        assert_eq!(h[11], WebHour { hour: 11, visits: 1, seconds: 3600 });
        assert_eq!(h[12].seconds, 5);
        assert_eq!(h[23].seconds, 20);
        assert_eq!(h[8], WebHour { hour: 8, visits: 1, seconds: 700 });
        assert_eq!(h[9].seconds, 0, "01-12 is out of range");
        let total: i64 = h.iter().map(|x| x.seconds).sum();
        assert_eq!(total, db.web_totals(d(2026, 1, 5), d(2026, 1, 11)).unwrap().0);
    }

    #[test]
    fn histogram_has_seven_fixed_buckets() {
        let db = sample();
        let b = db.web_duration_histogram(d(2026, 1, 5), d(2026, 1, 11)).unwrap();
        let labels: Vec<&str> = b.iter().map(|x| x.label.as_str()).collect();
        assert_eq!(labels, ["<10s", "10-30s", "30s-1m", "1-3m", "3-10m", "10-30m", ">=30m"]);
        assert_eq!(b[0].min_sec, 0);
        assert_eq!(b[6].max_sec, None);
        for w in b.windows(2) {
            assert_eq!(w[0].max_sec, Some(w[1].min_sec));
        }
        // Rows: 1800 (10:00), 3600 (11:00), 60, 5, 20, 700.
        let counts: Vec<i64> = b.iter().map(|x| x.count).collect();
        assert_eq!(counts, [1, 1, 0, 1, 0, 1, 2]);
        assert_eq!(b[6].seconds, 5400);
        assert_eq!(b[3].seconds, 60, "60s is in 1-3m (min inclusive)");
        assert_eq!(b[5].seconds, 700);
    }

    #[test]
    fn histogram_empty_range_is_zero_filled() {
        let db = Db::open_in_memory().unwrap();
        let b = db.web_duration_histogram(d(2026, 1, 5), d(2026, 1, 5)).unwrap();
        assert_eq!(b.len(), 7);
        assert!(b.iter().all(|x| x.count == 0 && x.seconds == 0));
    }

    #[test]
    fn top_pages_ranked_by_seconds() {
        let db = sample();
        db.set_web_icon("https://github.com/", "WebFavicons/gh.png").unwrap();
        let p = db.top_pages(d(2026, 1, 5), d(2026, 1, 11), 10).unwrap();
        assert_eq!(p.len(), 4);
        assert_eq!(p[0].url, "https://github.com/a");
        assert_eq!(p[0].title, "Repo A");
        assert_eq!(p[0].seconds, 5400);
        assert_eq!(p[0].visits, 2);
        assert_eq!(p[0].domain, "github.com");
        assert_eq!(p[0].site_icon, "WebFavicons/gh.png");
        assert_eq!(p[0].last_visit, "2026-01-05 11:00:00");
        assert_eq!(p[1].url, "https://news.example.com/1");
        let docs = p.iter().find(|x| x.url == "https://docs.rs/x").unwrap();
        assert_eq!((docs.seconds, docs.visits), (25, 2));
        assert_eq!(docs.last_visit, "2026-01-07 23:00:00");
        assert_eq!(docs.site_id, db.site_usage(d(2026, 1, 7), d(2026, 1, 7), None, 0).unwrap()[0].site.id);
        assert_eq!(db.top_pages(d(2026, 1, 5), d(2026, 1, 11), 2).unwrap().len(), 2);
        assert!(db.top_pages(d(2026, 2, 1), d(2026, 2, 2), 10).unwrap().is_empty());
    }

    #[test]
    fn coverage_counts_only_browsers() {
        let db = sample();
        for name in ["chrome", "MSEdge", "Code", "firefox"] {
            db.ensure_app(name, "", "", "").unwrap();
        }
        db.record_app_duration("chrome", 4000, dt("2026-01-05 10:00:00")).unwrap();
        db.record_app_duration("MSEdge", 600, dt("2026-01-06 09:00:00")).unwrap();
        db.record_app_duration("Code", 9000, dt("2026-01-05 13:00:00")).unwrap();
        db.record_app_duration("firefox", 300, dt("2026-01-20 09:00:00")).unwrap(); // out of range
        let cov = db.web_coverage(d(2026, 1, 5), d(2026, 1, 11)).unwrap();
        assert_eq!(cov.browser_seconds, 4600);
        assert_eq!(cov.web_seconds, 1800 + 3600 + 60 + 5 + 20 + 700);
        let names: Vec<&str> = cov.browsers.iter().map(|b| b.name.as_str()).collect();
        assert_eq!(names, ["chrome", "MSEdge"]);
        assert_eq!(cov.browsers[0].seconds, 4000);
        assert_eq!(cov.browsers[0].app.as_ref().unwrap().name, "chrome");

        let empty = Db::open_in_memory().unwrap().web_coverage(d(2026, 1, 5), d(2026, 1, 5)).unwrap();
        assert_eq!(empty, WebCoverage { browser_seconds: 0, web_seconds: 0, browsers: vec![] });
    }

    /// Browser foreground time is read from hour rows; duplicate legacy rows of one
    /// browser-hour are merged and capped like everywhere else.
    #[test]
    fn coverage_caps_duplicate_browser_hour_rows() {
        let db = Db::open_in_memory().unwrap();
        db.ensure_app("chrome", "", "", "").unwrap();
        {
            let c = db.conn();
            for t in [3600, 325] {
                c.execute("INSERT INTO HoursLogModels (DataTime, Time, AppModelID) VALUES ('2026-01-05 20:00:00', ?1, 1)", [t]).unwrap();
            }
        }
        let cov = db.web_coverage(d(2026, 1, 5), d(2026, 1, 5)).unwrap();
        assert_eq!(cov.browser_seconds, 3600);
        assert_eq!(cov.browsers[0].seconds, 3600);
    }

    #[test]
    fn browser_name_matching() {
        assert!(is_browser_process("chrome"));
        assert!(is_browser_process("Chrome.EXE"));
        assert!(is_browser_process("360se"));
        assert!(is_browser_process(" Zen "));
        assert!(!is_browser_process("chromedriver"));
        assert!(!is_browser_process("explorer"));
        assert_eq!(BROWSER_PROCESSES.len(), 28);
    }

    #[test]
    fn site_trends_daily_series() {
        let db = sample();
        let t = db.site_trends(d(2026, 1, 5), d(2026, 1, 11), 2).unwrap();
        assert_eq!(t.len(), 2);
        assert_eq!(t[0].site.domain, "github.com");
        assert_eq!(t[0].total, 5460);
        assert_eq!(t[0].series, vec![5460, 0, 0, 0, 0, 0, 0]);
        assert_eq!(t[1].site.domain, "news.example.com");
        assert_eq!(t[1].series, vec![0, 0, 0, 0, 0, 0, 700]);
        for x in &t {
            assert_eq!(x.series.len(), 7);
            assert_eq!(x.series.iter().sum::<i64>(), x.total);
        }
        let all = db.site_trends(d(2026, 1, 5), d(2026, 1, 11), 10).unwrap();
        assert_eq!(all.len(), 3);
        assert_eq!(all[2].series, vec![5, 0, 20, 0, 0, 0, 0]);
        assert!(db.site_trends(d(2026, 1, 5), d(2026, 1, 11), 0).unwrap().is_empty());
        assert!(db.site_trends(d(2026, 1, 11), d(2026, 1, 5), 5).unwrap().is_empty());
        assert_eq!(range_days(d(2026, 1, 30), d(2026, 2, 2)).len(), 4);
    }

    #[test]
    fn punchcard_168_cells_monday_first() {
        let db = sample();
        let p = db.web_punchcard(d(2026, 1, 5), d(2026, 1, 11)).unwrap();
        assert_eq!(p.len(), 168);
        assert_eq!((p[0].weekday, p[0].hour), (0, 0));
        assert_eq!((p[167].weekday, p[167].hour), (6, 23));
        let at = |w: usize, h: usize| p[w * 24 + h].seconds;
        assert_eq!(at(0, 10), 1860); // Monday
        assert_eq!(at(0, 11), 3600);
        assert_eq!(at(2, 23), 20); // Wednesday
        assert_eq!(at(6, 8), 700); // Sunday
        assert_eq!(p.iter().map(|c| c.seconds).sum::<i64>(), 1860 + 3600 + 5 + 20 + 700);
    }

    /// Insert a raw browse-log row (legacy C# data may contain duplicate (UrlId, LogTime)
    /// rows from its racy find-or-insert, and 0-second rows).
    fn raw_row(db: &Db, url: &str, log_time: &str, dur: Option<i64>) {
        let c = db.conn();
        let (url_id, site_id): (i64, i64) = c
            .query_row(
                "SELECT u.ID, l.SiteId FROM WebUrlModels u JOIN WebBrowseLogModels l ON l.UrlId=u.ID
                 WHERE u.Url=?1 LIMIT 1",
                [url],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .unwrap();
        c.execute(
            "INSERT INTO WebBrowseLogModels (UrlId, LogTime, Duration, SiteId) VALUES (?1,?2,?3,?4)",
            params![url_id, log_time, dur, site_id],
        )
        .unwrap();
    }

    #[test]
    fn duplicate_hour_rows_count_as_one_visit() {
        let db = Db::open_in_memory().unwrap();
        db.record_web_duration("https://a.com/x", "X", 20, dt("2026-01-05 10:05:00")).unwrap();
        raw_row(&db, "https://a.com/x", "2026-01-05 10:00:00", Some(25));
        let (s, e) = (d(2026, 1, 5), d(2026, 1, 5));
        let h = db.web_hours(s, e).unwrap();
        assert_eq!(h[10], WebHour { hour: 10, visits: 1, seconds: 45 });
        let p = db.top_pages(s, e, 10).unwrap();
        assert_eq!((p[0].visits, p[0].seconds), (1, 45));
        let b = db.web_duration_histogram(s, e).unwrap();
        let counts: Vec<i64> = b.iter().map(|x| x.count).collect();
        assert_eq!(counts, [0, 0, 1, 0, 0, 0, 0], "20s+25s in one url-hour is one 45s visit");
        assert_eq!(b[2].seconds, 45);
    }

    #[test]
    fn zero_and_null_duration_rows_are_not_visits() {
        let db = Db::open_in_memory().unwrap();
        db.record_web_duration("https://a.com/x", "X", 30, dt("2026-01-05 10:05:00")).unwrap();
        raw_row(&db, "https://a.com/x", "2026-01-05 11:00:00", Some(0));
        raw_row(&db, "https://a.com/x", "2026-01-05 12:00:00", None);
        let (s, e) = (d(2026, 1, 5), d(2026, 1, 5));
        let h = db.web_hours(s, e).unwrap();
        assert_eq!(h.iter().map(|x| x.visits).sum::<i64>(), 1);
        assert_eq!(h[11].visits, 0);
        assert_eq!(h[12].visits, 0);
        let b = db.web_duration_histogram(s, e).unwrap();
        assert_eq!(b.iter().map(|x| x.count).sum::<i64>(), 1);
        assert_eq!(b[0].count, 0, "0s/NULL rows must not inflate <10s");
        let p = db.top_pages(s, e, 10).unwrap();
        assert_eq!((p[0].visits, p[0].seconds), (1, 30));
        assert_eq!(p[0].last_visit, "2026-01-05 10:00:00", "0s rows are not a visit");
        // Seconds still agree with the KPI totals.
        assert_eq!(h.iter().map(|x| x.seconds).sum::<i64>(), db.web_totals(s, e).unwrap().0);
        assert!(db.site_trends(s, e, 5).unwrap()[0].series == vec![30]);
    }

    #[test]
    fn common_cn_browsers_recognised() {
        for n in ["360ChromeX.exe", "Quark", "SLBrowser", "Twinkstar", "whale", "UCBrowser"] {
            assert!(is_browser_process(n), "{n}");
        }
        assert!(!is_browser_process("msedgewebview2"));
    }

    #[test]
    fn serializes_camel_case() {
        let b = DurationBucket { label: "<10s".into(), min_sec: 0, max_sec: None, count: 1, seconds: 2 };
        let j = serde_json::to_value(&b).unwrap();
        assert_eq!(j["minSec"], 0);
        assert!(j["maxSec"].is_null());
        let p = TopPage {
            url: String::new(),
            title: String::new(),
            site_id: 1,
            domain: String::new(),
            site_icon: String::new(),
            seconds: 0,
            visits: 0,
            last_visit: String::new(),
        };
        let j = serde_json::to_value(&p).unwrap();
        for k in ["siteId", "siteIcon", "lastVisit"] {
            assert!(j.get(k).is_some(), "{k}");
        }
        let c = WebCoverage { browser_seconds: 1, web_seconds: 2, browsers: vec![] };
        let j = serde_json::to_value(&c).unwrap();
        assert!(j.get("browserSeconds").is_some() && j.get("webSeconds").is_some());
    }
}

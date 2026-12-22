//! CSV export (UTF-8 with BOM so Excel opens Chinese text correctly) and the table for 复制为表格.

use std::collections::HashMap;
use std::io::Write;
use std::path::{Path, PathBuf};

use anyhow::Result;
use chrono::NaiveDate;

use crate::categories::{app_display, site_display};
use crate::db::Db;

fn csv_field(s: &str) -> String {
    if s.contains([',', '"', '\n', '\r']) {
        format!("\"{}\"", s.replace('"', "\"\""))
    } else {
        s.to_string()
    }
}

fn write_csv(path: &Path, header: &[&str], rows: impl Iterator<Item = Vec<String>>) -> Result<()> {
    let mut f = std::io::BufWriter::new(std::fs::File::create(path)?);
    f.write_all(b"\xEF\xBB\xBF")?;
    writeln!(f, "{}", header.join(","))?;
    for r in rows {
        writeln!(f, "{}", r.iter().map(|s| csv_field(s)).collect::<Vec<_>>().join(","))?;
    }
    f.flush()?;
    Ok(())
}

fn range_label(start: NaiveDate, end: NaiveDate) -> String {
    let (a, b) = (start.format("%Y年%m月").to_string(), end.format("%Y年%m月").to_string());
    if a == b { a } else { format!("{a}-{b}") }
}

/// Export app and web data to CSV files in `dir`. Returns the written paths.
pub fn export(db: &Db, dir: &Path, start: NaiveDate, end: NaiveDate) -> Result<Vec<PathBuf>> {
    std::fs::create_dir_all(dir)?;
    let label = range_label(start, end);
    let cats: HashMap<i64, String> =
        db.categories()?.into_iter().map(|c| (c.id, c.name)).collect();
    let cat = |id: i64| cats.get(&id).cloned().unwrap_or_else(|| "未分类".into());
    let (daily, hourly) = db.export_rows(start, end)?;
    let web = db.web_export_rows(start, end)?;
    log::info!("export {start}..{end}: {} day, {} hour, {} web row(s)", daily.len(), hourly.len(), web.len());
    let mut out = Vec::new();

    let p = dir.join(format!("Tai数据({label})-每日.csv"));
    write_csv(
        &p,
        &["日期", "应用", "描述", "时长（秒）", "分类"],
        daily.into_iter().map(|(t, a, s)| vec![t[..10.min(t.len())].to_string(), a.name.clone(), a.description.clone(), s.to_string(), cat(a.category_id)]),
    )?;
    out.push(p);

    let p = dir.join(format!("Tai数据({label})-时段.csv"));
    write_csv(
        &p,
        &["时段", "应用", "描述", "时长（秒）", "分类"],
        hourly.into_iter().map(|(t, a, s)| vec![t, a.name.clone(), a.description.clone(), s.to_string(), cat(a.category_id)]),
    )?;
    out.push(p);

    let p = dir.join(format!("Tai网页统计数据({label}).csv"));
    write_csv(
        &p,
        &["时间", "标题", "网址", "时长（秒）"],
        web.into_iter().map(|(t, ti, u, s)| vec![t, ti, u, s.to_string()]),
    )?;
    out.push(p);
    Ok(out)
}

/// 复制为表格 (#183): apps, then sites, as tab-separated text with a header line. One row each for the whole range, most
/// used first, or one per day (`daily`, oldest day first). Covers what the CSV export covers, with the names and totals
/// of the pages. No trailing newline, so an empty range gives just the header line.
pub fn table_text(db: &Db, start: NaiveDate, end: NaiveDate, daily: bool) -> Result<String> {
    type Names = HashMap<i64, (String, i64)>;
    let apps: Names =
        db.all_apps()?.into_iter().map(|a| (a.id, (app_display(&a.name, &a.alias, a.shown_description()), a.category_id))).collect();
    let sites: Names =
        db.all_sites()?.into_iter().map(|s| (s.id, (site_display(&s.title, &s.domain, &s.alias), s.category_id))).collect();
    let app_cats: HashMap<i64, String> = db.categories()?.into_iter().map(|c| (c.id, c.name)).collect();
    let site_cats: HashMap<i64, String> = db.web_categories()?.into_iter().map(|c| (c.id, c.name)).collect();

    let mut out = String::from(if daily { "日期\t类型\t名称\t分类\t时长\t秒" } else { "类型\t名称\t分类\t时长\t秒" });
    let parts = [
        ("应用", db.app_day_rows(start, end)?, apps, app_cats),
        ("网站", db.site_day_rows(start, end)?, sites, site_cats),
    ];
    for (kind, mut rows, names, cats) in parts {
        if !daily {
            let mut sum: HashMap<i64, i64> = HashMap::new();
            for (_, id, secs) in rows {
                *sum.entry(id).or_default() += secs;
            }
            rows = sum.into_iter().map(|(id, secs)| (String::new(), id, secs)).collect();
            rows.sort_by_key(|&(_, id, secs)| (-secs, id));
        }
        for (day, id, secs) in rows {
            let Some((name, cat)) = names.get(&id) else { continue };
            let cat = cats.get(cat).map_or("未分类", String::as_str);
            out.push('\n');
            if daily {
                out.push_str(&day);
                out.push('\t');
            }
            out.push_str(&format!("{kind}\t{}\t{}\t{}:{:02}\t{secs}", cell(name), cell(cat), secs / 3600, secs % 3600 / 60));
        }
    }
    Ok(out)
}

/// A name that stays in its cell.
fn cell(s: &str) -> String {
    s.split(['\t', '\n', '\r']).map(str::trim).filter(|p| !p.is_empty()).collect::<Vec<_>>().join(" ")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn exports_with_escaping() {
        let db = Db::open_in_memory().unwrap();
        db.ensure_app("a", "Desc, with comma", "", "").unwrap();
        let t = NaiveDate::from_ymd_opt(2026, 1, 5).unwrap().and_hms_opt(10, 0, 0).unwrap();
        db.record_app_duration("a", 30, t).unwrap();
        let dir = tempfile::tempdir().unwrap();
        let d = t.date();
        let files = export(&db, dir.path(), d, d).unwrap();
        let text = std::fs::read_to_string(&files[0]).unwrap();
        assert!(text.starts_with('\u{feff}'));
        assert!(text.contains("\"Desc, with comma\""));
        assert!(text.contains("2026-01-05,a,"));
    }

    /// #183: totals per app and site, or per day; names, categories and caps as on the pages.
    #[test]
    fn copies_a_table() {
        let db = Db::open_in_memory().unwrap();
        let d = |n| NaiveDate::from_ymd_opt(2026, 1, n).unwrap();
        let at = |n: u32, h: u32| d(n).and_hms_opt(h, 0, 0).unwrap();
        assert_eq!(table_text(&db, d(5), d(6), false).unwrap(), "类型\t名称\t分类\t时长\t秒", "nothing recorded");

        let a = db.ensure_app("code", "Visual\tStudio\nCode", "", "").unwrap();
        db.ensure_app("term", "", "", "").unwrap();
        let cat = db.create_category(&crate::models::Category { name: "写代码".into(), ..Default::default() }).unwrap();
        db.set_app_category(&[a.id], cat).unwrap();
        db.record_app_duration("code", 3600, at(5, 10)).unwrap();
        db.record_app_duration("code", 725, at(6, 10)).unwrap();
        db.record_app_duration("term", 59, at(6, 11)).unwrap();
        db.record_app_duration("term", 600, at(7, 11)).unwrap();
        // two rows for one clock hour, more than an hour together (1.x data)
        db.conn()
            .execute_batch(
                "INSERT INTO WebSiteModels (ID, Title, Domain, CategoryID) VALUES (1, 'github', 'github.com', 0);
                 INSERT INTO WebBrowseLogModels (UrlId, SiteId, LogTime, Duration) VALUES
                   (1, 1, '2026-01-06 09:00:00', 3000), (2, 1, '2026-01-06 09:00:00', 3000);",
            )
            .unwrap();

        assert_eq!(
            table_text(&db, d(5), d(6), false).unwrap(),
            "类型\t名称\t分类\t时长\t秒\n\
             应用\tVisual Studio Code\t写代码\t1:12\t4325\n\
             应用\tterm\t未分类\t0:00\t59\n\
             网站\tgithub\t未分类\t1:00\t3600"
        );
        assert_eq!(
            table_text(&db, d(5), d(6), true).unwrap(),
            "日期\t类型\t名称\t分类\t时长\t秒\n\
             2026-01-05\t应用\tVisual Studio Code\t写代码\t1:00\t3600\n\
             2026-01-06\t应用\tVisual Studio Code\t写代码\t0:12\t725\n\
             2026-01-06\t应用\tterm\t未分类\t0:00\t59\n\
             2026-01-06\t网站\tgithub\t未分类\t1:00\t3600"
        );
    }
}

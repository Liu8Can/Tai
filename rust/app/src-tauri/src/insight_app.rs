//! Tauri commands for app insights (owned by the backend-app agent).
//! Contract: `app/src/lib/insights.ts`. Dates are `yyyy-MM-dd`, inclusive.
//! `async`: run on the thread pool, not the main thread, so a slow query (years of
//! history, or waiting on the DB lock held by the tracker) never freezes the window.

use chrono::NaiveDate;
use tai_core::insights::*;
use tai_core::models::Bucket;
use tauri::State;

use crate::AppState;

type R<T> = Result<T, String>;

fn e<E: std::fmt::Display>(err: E) -> String {
    format!("{err:#}")
}

fn d(s: &str) -> R<NaiveDate> {
    NaiveDate::parse_from_str(s, "%Y-%m-%d").map_err(|_| format!("bad date: {s}"))
}

#[tauri::command(async)]
pub fn insight_punchcard(st: State<AppState>, start: String, end: String) -> R<Vec<PunchCell>> {
    st.shared.db.punchcard(d(&start)?, d(&end)?).map_err(e)
}

#[tauri::command(async)]
pub fn insight_daily_rhythm(st: State<AppState>, start: String, end: String) -> R<Vec<DayRhythm>> {
    st.shared.db.daily_rhythm(d(&start)?, d(&end)?).map_err(e)
}

#[tauri::command(async)]
pub fn insight_app_trends(st: State<AppState>, start: String, end: String, top: usize) -> R<Vec<AppTrend>> {
    st.shared.db.app_trends(d(&start)?, d(&end)?, top).map_err(e)
}

#[tauri::command(async)]
pub fn insight_period_compare(
    st: State<AppState>,
    start: String,
    end: String,
    prev_start: String,
    prev_end: String,
    top: usize,
) -> R<Vec<AppCompare>> {
    st.shared.db.period_compare(d(&start)?, d(&end)?, d(&prev_start)?, d(&prev_end)?, top).map_err(e)
}

#[tauri::command(async)]
pub fn insight_app_streak(st: State<AppState>, app_id: i64) -> R<AppStreak> {
    st.shared.db.app_streak(app_id).map_err(e)
}

#[tauri::command(async)]
pub fn insight_top_streaks(st: State<AppState>, top: usize) -> R<Vec<AppStreak>> {
    st.shared.db.top_streaks(top).map_err(e)
}

#[tauri::command(async)]
pub fn insight_new_apps(st: State<AppState>, start: String, end: String) -> R<Vec<NewApp>> {
    st.shared.db.new_apps(d(&start)?, d(&end)?).map_err(e)
}

#[tauri::command(async)]
pub fn insight_year_calendar(st: State<AppState>, year: i32, app_id: Option<i64>) -> R<Vec<Bucket>> {
    st.shared.db.year_calendar(year, app_id).map_err(e)
}

#[tauri::command(async)]
pub fn insight_hour_profile(st: State<AppState>, start: String, end: String, app_id: Option<i64>) -> R<Vec<f64>> {
    st.shared.db.hour_profile(d(&start)?, d(&end)?, app_id).map_err(e)
}

#[tauri::command(async)]
pub fn insight_focus_blocks(st: State<AppState>, start: String, end: String) -> R<Vec<FocusBlock>> {
    st.shared.db.focus_blocks(d(&start)?, d(&end)?).map_err(e)
}

#[tauri::command(async)]
pub fn insight_category_apps(st: State<AppState>, start: String, end: String, per_category: usize) -> R<Vec<CategoryAppLink>> {
    st.shared.db.category_apps(d(&start)?, d(&end)?, per_category).map_err(e)
}

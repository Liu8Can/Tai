//! "从 1.x 导入": IPC commands around `tai_core::legacy` (discovery, import, marker, 1.x autostart).

use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};

use serde::Serialize;
use serde_json::json;
use tai_core::legacy::{self, Env, ImportError, LegacyCandidate, LegacyStatus};
use tai_core::tracker::Tracker;
use tai_core::Config;
use tauri::{AppHandle, Emitter, Manager, State};

use crate::err::coded;
use crate::{is_sandbox, AppState};

type R<T> = Result<T, String>;

const CMD: &str = "legacy_import";

/// One import at a time.
static IMPORTING: AtomicBool = AtomicBool::new(false);

fn root(st: &State<AppState>) -> PathBuf {
    st.shared.data_dir.clone()
}

async fn blocking<T: Send + 'static>(f: impl FnOnce() -> R<T> + Send + 'static) -> R<T> {
    tauri::async_runtime::spawn_blocking(f).await.map_err(crate::diagnostics::ipc_err("legacy (blocking task)"))?
}

/// Marker state, whether 2.0 is a fresh install (no records older than 7 days) and whether it has any records.
#[tauri::command]
pub fn legacy_status(st: State<AppState>) -> R<LegacyStatus> {
    legacy::status(&st.shared.db, &root(&st)).map_err(crate::diagnostics::ipc_err("legacy_status"))
}

/// Every 1.x folder found on this machine, most days first (none in a sandbox without `TAI_LEGACY_DIRS`).
#[tauri::command]
pub async fn legacy_scan(st: State<'_, AppState>) -> R<Vec<LegacyCandidate>> {
    let root = root(&st);
    blocking(move || Ok(legacy::scan(&root, is_sandbox()))).await
}

/// Validate a folder the user picked (the 1.x folder or its `Data` folder).
#[tauri::command]
pub async fn legacy_inspect(st: State<'_, AppState>, dir: String) -> R<LegacyCandidate> {
    let root = root(&st);
    blocking(move || legacy::inspect_picked(Path::new(&dir), &root).ok_or_else(|| coded("legacy_inspect", "notTai", json!({}))))
        .await
}

#[tauri::command]
pub fn legacy_dismiss(st: State<AppState>) -> R<()> {
    legacy::write_marker(&root(&st), "dismissed", None).map_err(crate::diagnostics::ipc_err("legacy_dismiss"))
}

/// Turn off the 1.x autostart task. Ok(false) when Windows refused (no admin rights) or in a sandbox.
#[tauri::command]
pub async fn legacy_disable_autostart() -> R<bool> {
    if is_sandbox() {
        log::info!("sandbox: skip disabling the 1.x autostart task");
        return Ok(false);
    }
    blocking(|| {
        let ok = legacy::disable_autostart();
        log::info!("disable 1.x autostart task: {ok}");
        Ok(ok)
    })
    .await
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportSummary {
    #[serde(flatten)]
    report: legacy::ImportReport,
    /// The 1.x autostart task still starts the imported folder.
    autostart: bool,
    config_imported: bool,
}

/// Import the 1.x folder `dir`: database content (in place), missing icons, settings. Runs off the main thread.
#[tauri::command]
pub async fn legacy_import(app: AppHandle, dir: String) -> R<ImportSummary> {
    if IMPORTING.swap(true, Ordering::SeqCst) {
        return Err(coded(CMD, "busy", json!({})));
    }
    let h = app.clone();
    let r = tauri::async_runtime::spawn_blocking(move || import(&h, Path::new(&dir))).await.map_err(crate::diagnostics::ipc_err("legacy_import (task)"));
    IMPORTING.store(false, Ordering::SeqCst);
    let r = r?;
    if r.is_ok() {
        let _ = app.emit("tai://updated", ());
    }
    r
}

fn restore_failed(backup: Option<&str>) -> String {
    match backup {
        Some(b) => coded(CMD, "importRestoreFailed", json!({ "backup": b })),
        None => coded(CMD, "importRestoreFailedNoBackup", json!({})),
    }
}

fn import(app: &AppHandle, dir: &Path) -> R<ImportSummary> {
    let st = app.state::<AppState>();
    let shared = st.shared.clone();
    let root = shared.data_dir.clone();
    let dir = legacy::resolve_dir(dir).ok_or_else(|| coded(CMD, "notTai", json!({})))?;
    if legacy::path_key(&dir) == legacy::path_key(&root) {
        return Err(coded(CMD, "ownData", json!({})));
    }
    if Env::current().running_in(&dir) {
        return Err(coded(CMD, "legacyRunning", json!({})));
    }
    log::info!("legacy import started");

    // Stop writers: the web server first, then the tracker (flushes the open session).
    crate::apply_web_server(app, false);
    if let Some(mut t) = st.tracker.lock().take() {
        t.stop();
    }
    let restart = |web: bool| {
        *st.tracker.lock() = Some(Tracker::start(shared.clone()));
        crate::apply_web_server(app, web && !is_sandbox());
    };

    let report = match legacy::import_data(&shared.db, &root, &dir) {
        Ok(r) => r,
        Err(e) => {
            log::error!("legacy import: {e}");
            restart(shared.config.read().general.is_web_enabled);
            return Err(match e {
                ImportError::Unchanged(_) => coded(CMD, "importUnchanged", json!({})),
                ImportError::Restored(_) => coded(CMD, "importRestored", json!({})),
                ImportError::RestoreFailed { backup, .. } => restore_failed(backup.as_deref()),
            });
        }
    };

    // Settings: the 1.x config, with 2.0's own autostart choice kept.
    let current = shared.config.read().clone();
    let mut config_imported = false;
    let old_config = legacy::merged_config(&dir, &current);
    let has_config = old_config.is_some();
    // No usable 1.x settings: keep 2.0's, but not the reminders, whose ids belong to the replaced database.
    let old_config = old_config.or_else(|| (!current.reminders.is_empty()).then(|| Config { reminders: vec![], ..current.clone() }));
    if let Some(cfg) = old_config {
        if let Err(e) = cfg.save(&st.config_path) {
            log::error!("legacy import: save config: {e:#}");
            let back = legacy::restore(&shared.db, report.backup.as_deref().map(Path::new));
            restart(current.general.is_web_enabled);
            return Err(match back {
                Ok(()) => coded(CMD, "importRestored", json!({})),
                Err(re) => {
                    log::error!("legacy import: restore failed: {re:#}");
                    restore_failed(report.backup.as_deref())
                }
            });
        }
        crate::diagnostics::apply_level(&cfg);
        shared.set_config(cfg);
        config_imported = has_config;
    }

    restart(shared.config.read().general.is_web_enabled);
    if let Err(e) = legacy::write_marker(&root, "imported", Some(&legacy::display_path(&dir))) {
        log::error!("legacy import: marker: {e:#}");
    }
    log::info!("legacy import done: {} days, {} apps, {} icons", report.days, report.apps, report.icons_copied);
    Ok(ImportSummary { autostart: Env::current().autostart_in(&dir), config_imported, report })
}

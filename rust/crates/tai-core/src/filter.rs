//! Which apps and URLs get tracked (ignore lists, whitelist, built-in exclusions).

use std::collections::HashSet;

use regex::Regex;

use crate::config::Behavior;
use crate::url;

/// Processes never tracked (system shell components and Tai itself).
pub const DEFAULT_IGNORE_PROCESS: &[&str] = &[
    "Tai",
    "tai",
    "tai-app",
    "SearchHost",
    "Taskmgr",
    "ApplicationFrameHost",
    "StartMenuExperienceHost",
    "ShellExperienceHost",
    "OpenWith",
    "Updater",
    "LockApp",
    "dwm",
    "SystemSettingsAdminFlows",
];

const DEFAULT_IGNORE_URL: &[&str] = &["^chrome://(.*)", "^edge://(.*)", "^view-source:(.*)", "^about:(.*)", "^moz-extension://(.*)"];

/// An entry is treated as a regex if it contains regex metacharacters (C# rule).
fn looks_like_process_regex(s: &str) -> bool {
    s.chars().any(|c| matches!(c, '.' | '*' | '?' | '{' | '\\' | '[' | '^' | '|'))
}

fn looks_like_url_regex(s: &str) -> bool {
    s.chars().any(|c| matches!(c, '*' | '$' | '!' | '(' | ')' | '{' | '\\' | '[' | '^' | '|'))
}

fn compile(list: &[String], is_regex: fn(&str) -> bool) -> (HashSet<String>, Vec<Regex>) {
    let mut names = HashSet::new();
    let mut regs = Vec::new();
    for e in list {
        let e = e.trim();
        if e.is_empty() {
            continue;
        }
        if is_regex(e) {
            match Regex::new(e) {
                Ok(r) => regs.push(r),
                Err(err) => log::warn!("invalid regex '{e}': {err}"),
            }
        } else {
            names.insert(e.to_string());
        }
    }
    (names, regs)
}

/// Compiled filter rules; rebuild with [`Filter::new`] whenever the config changes.
pub struct Filter {
    ignore_names: HashSet<String>,
    ignore_regs: Vec<Regex>,
    white_enabled: bool,
    white_names: HashSet<String>,
    white_regs: Vec<Regex>,
    url_domains: HashSet<String>,
    url_regs: Vec<Regex>,
}

impl Filter {
    pub fn new(b: &Behavior) -> Self {
        let (ignore_names, ignore_regs) = compile(&b.ignore_process_list, looks_like_process_regex);
        let (white_names, white_regs) = compile(&b.process_white_list, looks_like_process_regex);
        let (url_domains, mut url_regs) = compile(&b.ignore_url_list, looks_like_url_regex);
        url_regs.extend(DEFAULT_IGNORE_URL.iter().map(|r| Regex::new(r).expect("builtin regex")));
        Self {
            ignore_names,
            ignore_regs,
            white_enabled: b.is_white_list && !b.process_white_list.is_empty(),
            white_names,
            white_regs,
            url_domains,
            url_regs,
        }
    }

    /// Whether this process (by name and executable path) should be tracked.
    pub fn should_track_app(&self, process: &str, exe_path: &str) -> bool {
        if process.is_empty() || exe_path.is_empty() || DEFAULT_IGNORE_PROCESS.contains(&process) {
            return false;
        }
        if self.is_app_ignored(process, exe_path) {
            return false;
        }
        if self.white_enabled {
            let white = self.white_names.contains(process)
                || self.white_regs.iter().any(|r| r.is_match(process) || r.is_match(exe_path));
            if !white {
                return false;
            }
        }
        true
    }

    /// Matched by the user's ignore list (exact name or regex on name/path).
    pub fn is_app_ignored(&self, process: &str, exe_path: &str) -> bool {
        self.ignore_names.contains(process) || self.ignore_regs.iter().any(|r| r.is_match(process) || r.is_match(exe_path))
    }

    pub fn is_url_ignored(&self, page_url: &str) -> bool {
        if page_url.is_empty() {
            return true;
        }
        self.url_domains.contains(&url::domain(page_url)) || self.url_regs.iter().any(|r| r.is_match(page_url))
    }

    /// True when only a regex (not an exact entry) ignores this domain.
    pub fn is_url_regex_ignored(&self, page_url: &str) -> bool {
        self.url_regs.iter().any(|r| r.is_match(page_url))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn app_rules() {
        let b = Behavior {
            ignore_process_list: vec!["steam".into(), r"^C:\\Games\\.*".into()],
            ..Default::default()
        };
        let f = Filter::new(&b);
        assert!(!f.should_track_app("steam", r"C:\steam.exe"));
        assert!(!f.should_track_app("game", r"C:\Games\game.exe"));
        assert!(!f.should_track_app("dwm", r"C:\Windows\dwm.exe"));
        assert!(f.should_track_app("Code", r"C:\Code.exe"));
        assert!(!f.should_track_app("Code", ""));
    }

    #[test]
    fn whitelist() {
        let b = Behavior { is_white_list: true, process_white_list: vec!["Code".into()], ..Default::default() };
        let f = Filter::new(&b);
        assert!(f.should_track_app("Code", r"C:\Code.exe"));
        assert!(!f.should_track_app("chrome", r"C:\chrome.exe"));
    }

    #[test]
    fn url_rules() {
        let b = Behavior { ignore_url_list: vec!["localhost:3000".into(), r"^https://mail\.".into()], ..Default::default() };
        let f = Filter::new(&b);
        assert!(f.is_url_ignored("http://localhost:3000/x"));
        assert!(f.is_url_ignored("https://mail.google.com/"));
        assert!(f.is_url_ignored("chrome://settings"));
        assert!(!f.is_url_ignored("https://github.com"));
        // a bad regex entry is skipped, not fatal
        let f = Filter::new(&Behavior { ignore_url_list: vec!["(".into()], ..Default::default() });
        assert!(!f.is_url_ignored("https://github.com"));
    }
}

//! Plain data types shared by the core and the UI (serialized camelCase for the frontend).

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct App {
    pub id: i64,
    pub name: String,
    pub alias: String,
    pub description: String,
    pub file: String,
    pub category_id: i64,
    pub icon_file: String,
    pub total_time: i64,
}

impl App {
    /// Display name: alias, then description, then process name (same order as the C# UI).
    pub fn display_name(&self) -> &str {
        if !self.alias.is_empty() {
            &self.alias
        } else if !self.description.is_empty() {
            &self.description
        } else {
            &self.name
        }
    }
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Category {
    pub id: i64,
    pub name: String,
    pub icon_file: String,
    pub color: String,
    pub is_directory_match: bool,
    pub directories: Vec<String>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct WebSite {
    pub id: i64,
    pub title: String,
    pub domain: String,
    pub alias: String,
    pub category_id: i64,
    pub icon_file: String,
    pub duration: i64,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct WebCategory {
    pub id: i64,
    pub name: String,
    pub icon_file: String,
    pub color: String,
}

/// An app with its total seconds in some range.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppUsage {
    pub app: App,
    pub seconds: i64,
}

/// A website with its total seconds in some range.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SiteUsage {
    pub site: WebSite,
    pub seconds: i64,
}

/// One bucket of a time series (hour / day / month), keyed by its start.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Bucket {
    /// `yyyy-MM-dd HH:mm:ss` start of the bucket.
    pub time: String,
    pub seconds: i64,
}

/// Seconds per category for one bucket (stacked charts).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CategoryBucket {
    pub time: String,
    /// `(category_id, seconds)`; category 0 is "uncategorized".
    pub values: Vec<(i64, i64)>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CategoryTotal {
    pub category_id: i64,
    pub seconds: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PageVisit {
    pub url: String,
    pub title: String,
    pub log_time: String,
    pub seconds: i64,
}

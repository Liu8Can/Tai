// Typed wrappers over the Rust IPC commands (see src-tauri/src/commands.rs).
import { invoke, convertFileSrc } from "@tauri-apps/api/core";

export interface App {
  id: number;
  name: string;
  alias: string;
  description: string;
  file: string;
  categoryId: number;
  iconFile: string;
  totalTime: number;
}
export interface Category {
  id: number;
  name: string;
  iconFile: string;
  color: string;
  isDirectoryMatch: boolean;
  directories: string[];
}
export interface WebSite {
  id: number;
  title: string;
  domain: string;
  alias: string;
  categoryId: number;
  iconFile: string;
  duration: number;
}
export interface WebCategory {
  id: number;
  name: string;
  iconFile: string;
  color: string;
}
export interface AppUsage { app: App; seconds: number }
export interface SiteUsage { site: WebSite; seconds: number }
export interface Bucket { time: string; seconds: number }
export interface CategoryBucket { time: string; values: [number, number][] }
export interface CategoryTotal { categoryId: number; seconds: number }
export interface PageVisit { url: string; title: string; logTime: string; seconds: number }
export interface Summary {
  totalSeconds: number;
  appCount: number;
  prevTotalSeconds: number;
  prevAppCount: number;
  top: AppUsage | null;
}
export interface WebSummary {
  totalSeconds: number;
  sites: number;
  pages: number;
  prevTotalSeconds: number;
  prevSites: number;
  prevPages: number;
}
export interface Status { state: "idle" | "tracking" | "away" | "locked"; process: string | null }
export interface IgnoreState { ignored: boolean; byRegex: boolean; whiteListed: boolean }
export interface AppInfo { version: string; dataDir: string; webServerRunning: boolean }

export interface Link { Name: string; ProcessList: string[] }
export interface Config {
  Links: Link[];
  General: {
    IsStartatboot: boolean;
    Theme: number;
    ThemeColor: string;
    IsSaveWindowSize: boolean;
    WindowWidth: number;
    WindowHeight: number;
    StartPage: number;
    IsStartupShowMainWindow: boolean;
    IndexPageFrequentUseNum: number;
    IndexPageMoreNum: number;
    IsWebEnabled: boolean;
  };
  Behavior: {
    IsSleepWatch: boolean;
    IgnoreProcessList: string[];
    IgnoreURLList: string[];
    IsWhiteList: boolean;
    ProcessWhiteList: string[];
  };
}

export type SeriesKind = "hour" | "day" | "month";
export type ListName = "ignoreProcess" | "ignoreUrl" | "whiteList";

export const isTauri = "__TAURI_INTERNALS__" in window;

function call<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  return invoke<T>(cmd, args);
}

export const api = {
  status: () => call<Status>("get_status"),
  config: () => call<Config>("get_config"),
  saveConfig: (config: Config) => call<void>("save_config", { config }),
  info: () => call<AppInfo>("app_info"),

  appUsage: (start: string, end: string, take?: number, skip?: number) =>
    call<AppUsage[]>("app_usage", { start, end, take, skip }),
  appUsageInHour: (hour: string) => call<AppUsage[]>("app_usage_in_hour", { hour }),
  appSummary: (start: string, end: string, prevStart: string, prevEnd: string) =>
    call<Summary>("app_summary", { start, end, prevStart, prevEnd }),
  appSeries: (kind: SeriesKind, start: string, end: string, appId?: number) =>
    call<Bucket[]>("app_series", { kind, start, end, appId }),
  categorySeries: (kind: SeriesKind, start: string, end: string) =>
    call<CategoryBucket[]>("category_series", { kind, start, end }),
  categoryTotals: (start: string, end: string) => call<CategoryTotal[]>("category_totals", { start, end }),
  allApps: () => call<App[]>("all_apps"),
  app: (id: number) => call<App | null>("get_app", { id }),
  appsByCategory: (categoryId: number) => call<App[]>("apps_by_category", { categoryId }),
  setAppCategory: (appIds: number[], categoryId: number) => call<void>("set_app_category", { appIds, categoryId }),
  setAppAlias: (appId: number, alias: string) => call<void>("set_app_alias", { appId, alias }),
  clearApp: (appId: number, month?: string) => call<void>("clear_app", { appId, month }),
  appIgnoreState: (process: string, exePath: string) => call<IgnoreState>("app_ignore_state", { process, exePath }),
  appsIgnored: (apps: [string, string][]) => call<boolean[]>("apps_ignored", { apps }),
  setListEntry: (list: ListName, value: string, on: boolean) => call<void>("set_list_entry", { list, value, on }),
  addToLink: (linkName: string, process: string) => call<void>("add_to_link", { linkName, process }),

  categories: () => call<Category[]>("categories"),
  saveCategory: (category: Category) => call<number>("save_category", { category }),
  deleteCategory: (id: number) => call<void>("delete_category", { id }),

  siteUsage: (start: string, end: string, take?: number, skip?: number) =>
    call<SiteUsage[]>("site_usage", { start, end, take, skip }),
  siteUsageInHour: (hour: string) => call<SiteUsage[]>("site_usage_in_hour", { hour }),
  webSummary: (start: string, end: string, prevStart: string, prevEnd: string) =>
    call<WebSummary>("web_summary", { start, end, prevStart, prevEnd }),
  webSeries: (kind: SeriesKind, start: string, end: string, siteId?: number) =>
    call<Bucket[]>("web_series", { kind, start, end, siteId }),
  webCategorySeries: (start: string, end: string) => call<CategoryBucket[]>("web_category_series", { start, end }),
  webCategoryTotals: (start: string, end: string) => call<CategoryTotal[]>("web_category_totals", { start, end }),
  site: (id: number) => call<WebSite | null>("get_site", { id }),
  pageVisits: (start: string, end: string, siteId: number) => call<PageVisit[]>("page_visits", { start, end, siteId }),
  allSites: () => call<WebSite[]>("all_sites"),
  sitesByCategory: (categoryId: number) => call<WebSite[]>("sites_by_category", { categoryId }),
  setSiteCategory: (siteIds: number[], categoryId: number) => call<void>("set_site_category", { siteIds, categoryId }),
  setSiteAlias: (siteId: number, alias: string) => call<void>("set_site_alias", { siteId, alias }),
  clearSite: (siteId: number) => call<void>("clear_site", { siteId }),
  urlIgnoreState: (domain: string) => call<IgnoreState>("url_ignore_state", { domain }),
  webCategories: () => call<WebCategory[]>("web_categories"),
  saveWebCategory: (category: WebCategory) => call<number>("save_web_category", { category }),
  deleteWebCategory: (id: number) => call<void>("delete_web_category", { id }),

  clearRange: (start: string, end: string) => call<void>("clear_range", { start, end }),
  exportData: (dir: string, start: string, end: string) => call<string[]>("export_data", { dir, start, end }),
  openPath: (path: string) => call<void>("open_path", { path }),
  revealInFolder: (path: string) => call<void>("reveal_in_folder", { path }),
  openUrl: (url: string) => call<void>("open_url", { url }),
  quit: () => call<void>("quit"),
};

/** URL for an icon stored as a path relative to the data root (`AppIcons\x.png`, `WebFavicons\y.ico`). */
export function iconUrl(file: string | undefined | null): string {
  if (!file) return "";
  const emoji = file.match(/Emoji\/\((\d+)\)\.png$/);
  if (emoji) return `/emoji/${emoji[1]}.png`;
  const norm = file.replace(/\\/g, "/");
  const i = Math.max(norm.lastIndexOf("AppIcons/"), norm.lastIndexOf("WebFavicons/"));
  if (i < 0) return "";
  const rel = norm.slice(i);
  return isTauri ? convertFileSrc(rel, "taiicon") : "";
}

/** Category icons are stored as the C# pack URI so the old app can still read them. */
export const emojiIconFile = (n: number) => `pack://application:,,,/Tai;component/Resources/Emoji/(${n}).png`;
export const EMOJI_COUNT = 44;

// Pure helpers for the site pages table (hour distributions come from lib/charts punchFromVisits / hoursFromVisits).
import type { PageVisit } from "../../lib/api";

export interface PageRow {
  url: string;
  title: string;
  visits: number;
  seconds: number;
  /** max logTime ("yyyy-MM-dd HH:mm:ss") */
  last: string;
}

/** Visits grouped by url; title = the most recent non-empty title. */
export function groupPages(visits: PageVisit[]): PageRow[] {
  const map = new Map<string, PageRow & { titleTime: string }>();
  for (const v of visits) {
    let r = map.get(v.url);
    if (!r) {
      r = { url: v.url, title: "", visits: 0, seconds: 0, last: v.logTime, titleTime: "" };
      map.set(v.url, r);
    }
    r.visits++;
    r.seconds += v.seconds;
    if (v.logTime > r.last) r.last = v.logTime;
    if (v.title && v.logTime >= r.titleTime) {
      r.title = v.title;
      r.titleTime = v.logTime;
    }
  }
  return [...map.values()].map(({ titleTime: _t, ...r }) => r);
}

/** "/path?query#hash" part of a url (falls back to the url itself). */
export function urlPath(url: string): string {
  try {
    const u = new URL(url.includes("://") ? url : `http://${url}`);
    const p = u.pathname + u.search + u.hash;
    return p === "/" ? "/" : p;
  } catch {
    return url;
  }
}

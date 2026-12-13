// Data loading + shaping for the 分类 pages (page-categories only).
import { api, type App, type Category, type CategoryBucket, type SiteUsage, type WebCategory, type WebSite } from "../../lib/api";
import { insights, type CategoryAppLink } from "../../lib/insights";
import { displayName, siteName } from "../../lib/actions";
import { addDays, today, weekStart, ymd } from "../../lib/time";
import type { CatMeta, HierGroup, HierLeaf } from "../charts";

export type Kind = "app" | "web";
export const kindNoun = (k: Kind) => (k === "app" ? "应用" : "网站");
const UNCAT_COLOR = "#a1a1aa";

/** Time window shared by the 分类 pages (week-to-date is nearly empty early in the week, so rolling windows exist). */
export type RangeKey = "week" | "d7" | "d30";
export const RANGE_KEY = "tai.categories.range";
export const RANGES: { value: RangeKey; label: string }[] = [
  { value: "week", label: "本周" },
  { value: "d7", label: "近 7 天" },
  { value: "d30", label: "近 30 天" },
];
export function savedRange(): RangeKey {
  const v = sessionStorage.getItem(RANGE_KEY);
  return v === "week" || v === "d30" ? v : "d7";
}
export interface RangeInfo {
  key: RangeKey;
  /** current window [s, e] (e = today) */
  s: Date;
  e: Date;
  /** previous window of the same length */
  ps: Date;
  pe: Date;
  /** trend window for sparklines / daily bars (≥ 14 days, ends today) */
  ts: Date;
  days: number;
  /** long label (本周 / 近 7 天 …) and the short one used inside cards */
  label: string;
  short: string;
  /** previous-window label for deltas */
  prevLabel: string;
}
export function rangeInfo(key: RangeKey): RangeInfo {
  const t = today();
  const s = key === "week" ? weekStart(t) : addDays(t, key === "d7" ? -6 : -29);
  const days = Math.round((t.getTime() - s.getTime()) / 86400000) + 1;
  const back = key === "week" ? 7 : days;
  const trend = Math.max(14, days);
  return {
    key,
    s,
    e: t,
    ps: addDays(s, -back),
    pe: addDays(t, -back),
    ts: addDays(t, -(trend - 1)),
    days,
    label: key === "week" ? "本周" : key === "d7" ? "近 7 天" : "近 30 天",
    short: key === "week" ? "本周" : key === "d7" ? "7 天" : "30 天",
    prevLabel: key === "week" ? "上周同期" : "上一周期",
  };
}
const md = (d: Date) => `${d.getMonth() + 1}月${d.getDate()}日`;
export const rangeText = (r: RangeInfo) => (r.days === 1 ? md(r.s) : `${md(r.s)} – ${md(r.e)}`);

/** Raw data for the overview page; colours are applied later (they depend on theme + categories). */
export interface OverviewData {
  kind: Kind;
  range: RangeKey;
  counts: Record<number, number>;
  totals: Record<number, number>;
  prevTotals: Record<number, number>;
  weekTotal: number;
  prevTotal: number;
  /** daily buckets over the trend window (≥ 14 days, ending today). */
  series: CategoryBucket[];
  links: CategoryAppLink[];
  sites: SiteUsage[];
}

/** Module-level cache so a remount (query change re-keys the route) renders instantly. */
export const overviewCache: Partial<Record<string, OverviewData>> = {};
export const cacheKey = (k: Kind, r: RangeKey) => `${k}:${r}`;

const sumById = (rows: { categoryId: number; seconds: number }[]) => {
  const out: Record<number, number> = {};
  for (const t of rows) out[t.categoryId] = (out[t.categoryId] ?? 0) + t.seconds;
  return out;
};
const sumAll = (r: Record<number, number>) => Object.values(r).reduce((a, b) => a + b, 0);

export async function loadOverview(kind: Kind, range: RangeKey): Promise<OverviewData> {
  const r = rangeInfo(range);
  const [s, e, ps, pe, ts] = [ymd(r.s), ymd(r.e), ymd(r.ps), ymd(r.pe), ymd(r.ts)];
  const counts: Record<number, number> = {};
  let tot: { categoryId: number; seconds: number }[];
  let prev: { categoryId: number; seconds: number }[];
  let series: CategoryBucket[] = [];
  let links: CategoryAppLink[] = [];
  let sites: SiteUsage[] = [];
  if (kind === "app") {
    const [apps, t1, t0, ser, lk] = await Promise.all([
      api.allApps(),
      api.categoryTotals(s, e),
      api.categoryTotals(ps, pe),
      api.categorySeries("day", ts, e),
      insights.categoryApps(s, e, 6),
    ]);
    for (const a of apps) counts[a.categoryId] = (counts[a.categoryId] ?? 0) + 1;
    [tot, prev, series, links] = [t1, t0, ser, lk];
  } else {
    const [all, t1, t0, ser, su] = await Promise.all([
      api.allSites(),
      api.webCategoryTotals(s, e),
      api.webCategoryTotals(ps, pe),
      api.webCategorySeries(ts, e),
      api.siteUsage(s, e, 80),
    ]);
    for (const x of all) counts[x.categoryId] = (counts[x.categoryId] ?? 0) + 1;
    [tot, prev, series, sites] = [t1, t0, ser, su];
  }
  const totals = sumById(tot);
  const prevTotals = sumById(prev);
  return {
    kind,
    range,
    counts,
    totals,
    prevTotals,
    weekTotal: sumAll(totals),
    prevTotal: sumAll(prevTotals),
    series,
    links,
    sites,
  };
}

/** Values for one category from a list of category buckets. */
export function seriesOf(buckets: CategoryBucket[], id: number): number[] {
  return buckets.map((b) => b.values.find((v) => v[0] === id)?.[1] ?? 0);
}

const OTHER_MIN = 60;

function finish(map: Map<number, HierLeaf[]>, totals: Record<number, number>, cats: CatMeta[]): HierGroup[] {
  const ids = new Set<number>([...map.keys(), ...Object.keys(totals).map(Number)]);
  const groups: HierGroup[] = [];
  for (const id of ids) {
    const children = (map.get(id) ?? []).sort((a, b) => b.value - a.value);
    const sum = children.reduce((s, c) => s + c.value, 0);
    const rem = (totals[id] ?? 0) - sum;
    if (rem >= OTHER_MIN) children.push({ id: -1 - id, name: "其他", value: rem });
    if (!children.length) continue;
    const meta = cats.find((c) => c.id === id) ?? cats.find((c) => c.id === 0);
    groups.push({ id, name: meta?.name ?? "未分类", color: meta?.color ?? UNCAT_COLOR, children });
  }
  const total = (g: HierGroup) => g.children.reduce((s, c) => s + c.value, 0);
  return groups.filter((g) => total(g) > 0).sort((a, b) => total(b) - total(a));
}

/** categoryApps (top 6 per category) + a folded "其他" leaf so the inner ring equals the real category total. */
export function hierApps(links: CategoryAppLink[], totals: Record<number, number>, cats: CatMeta[]): HierGroup[] {
  const map = new Map<number, HierLeaf[]>();
  for (const l of links) {
    if (l.seconds <= 0) continue;
    const arr = map.get(l.categoryId) ?? [];
    arr.push({ id: l.app.id, name: displayName(l.app), value: l.seconds, iconFile: l.app.iconFile });
    map.set(l.categoryId, arr);
  }
  return finish(map, totals, cats);
}

/** siteUsage grouped by web category, top 6 sites each, the rest folded into "其他". */
export function hierSites(list: SiteUsage[], totals: Record<number, number>, cats: CatMeta[]): HierGroup[] {
  const map = new Map<number, HierLeaf[]>();
  for (const u of list) {
    if (u.seconds <= 0) continue;
    const arr = map.get(u.site.categoryId) ?? [];
    if (arr.length < 6) arr.push({ id: u.site.id, name: siteName(u.site), value: u.seconds, iconFile: u.site.iconFile });
    map.set(u.site.categoryId, arr);
  }
  return finish(map, totals, cats);
}

/** Normalised member row shared by the members page and the add dialog. */
export interface MemberItem {
  id: number;
  name: string;
  sub: string;
  icon: string;
  total: number;
  categoryId: number;
  raw: App | WebSite;
}
export const appItem = (a: App): MemberItem => ({
  id: a.id,
  name: displayName(a),
  sub: a.name,
  icon: a.iconFile,
  total: a.totalTime,
  categoryId: a.categoryId,
  raw: a,
});
export const siteItem = (s: WebSite): MemberItem => ({
  id: s.id,
  name: siteName(s),
  sub: s.domain,
  icon: s.iconFile,
  total: s.duration,
  categoryId: s.categoryId,
  raw: s,
});

export function matchItem(i: MemberItem, q: string): boolean {
  const k = q.trim().toLowerCase();
  if (!k) return true;
  if (i.name.toLowerCase().includes(k) || i.sub.toLowerCase().includes(k)) return true;
  const r = i.raw as Partial<App>;
  return !!r.alias?.toLowerCase().includes(k) || !!r.description?.toLowerCase().includes(k);
}

export async function assignCategory(kind: Kind, ids: number[], to: number) {
  if (kind === "app") await api.setAppCategory(ids, to);
  else await api.setSiteCategory(ids, to);
}

export type AnyCategory = Category | WebCategory;

export interface LegendRow { id: number; name: string; color: string; seconds: number; prev?: number }

// Chart theme, tokens, formatters, tooltip HTML helpers, data shapers and option builders.
// Spec: app/design/02-charts.md. All ECharts charts render through components/Chart.vue.
import { nextTick, ref, watch } from "vue";
import type { EChartsCoreOption } from "echarts/core";
import { state } from "./store";
import { dur, parseYmd, today, weekdayName, ymd, ym, type Period } from "./time";
import { displayName, siteName } from "./actions";
import type { AppUsage, Bucket, CategoryBucket, PageVisit, SeriesKind, SiteUsage } from "./api";
import type { AppCompare, CategoryAppLink, DurationBucket, PunchCell } from "./insights";

// ------------------------------------------------------------------ tokens & theme reactivity

/** Bumped (after the DOM class flip) whenever dark mode / accent changes. */
export const themeTick = ref(0);
let cache: ChartTokens | null = null;
let cacheDark: boolean | null = null;
const rootIsDark = () => document.documentElement.classList.contains("dark");
function invalidateTheme() {
  cache = null;
  themeTick.value++;
}
watch(
  () => [state.dark, state.config?.General.Theme, state.config?.General.ThemeColor],
  () => nextTick(invalidateTheme),
);
// Also follow the real <html> class/style (dark, custom-accent, --user-accent), whoever flips it: tokens read
// while the class was stale would otherwise stick (light gridlines / white calendar cells on a dark page).
if (typeof MutationObserver !== "undefined" && typeof document !== "undefined") {
  let lastSig = "";
  const sig = () => document.documentElement.className + "|" + document.documentElement.style.cssText;
  lastSig = sig();
  new MutationObserver(() => {
    const s = sig();
    if (s === lastSig) return;
    lastSig = s;
    invalidateTheme();
  }).observe(document.documentElement, { attributes: true, attributeFilter: ["class", "style"] });
}

/** Wall-clock minute tick: "now" cursors / clock hands re-render once per minute. */
export const minuteTick = ref(Date.now());
setInterval(() => (minuteTick.value = Date.now()), 60_000);

export interface ChartTokens {
  fg: string;
  muted: string;
  subtle: string;
  border: string;
  grid: string;
  axis: string;
  card: string;
  popover: string;
  popoverFg: string;
  primary: string;
  primarySoft: string;
  coral: string;
  coralSoft: string;
  palette: string[];
  heat: string[];
  other: string;
  uncategorized: string;
  font: string;
  mono: string;
  shadowPop: string;
}

export function tokens(): ChartTokens {
  void themeTick.value;
  const dark = rootIsDark();
  if (cache && cacheDark !== dark) cache = null; // never serve light tokens on a dark page (or vice versa)
  cacheDark = dark;
  return (cache ??= readTokens());
}

/** Background tint for the 0–5h late-night band (Punchcard, StackedTimeline): subtler on dark, where coral reads brown. */
export const lateBand = () => alpha(tokens().coral, rootIsDark() ? 0.035 : 0.06);
export const palette = () => tokens().palette;
export const heatRamp = () => tokens().heat;

let probe: HTMLSpanElement | null = null;
let ctx: CanvasRenderingContext2D | null = null;
/** Any CSS colour expression (incl. var()/color-mix()) → `rgb()`/`rgba()` that zrender understands. */
export function resolveColor(expr: string): string {
  if (!probe) {
    probe = document.createElement("span");
    probe.style.display = "none";
    document.body.appendChild(probe);
  }
  probe.style.color = "";
  probe.style.color = expr;
  const css = getComputedStyle(probe).color;
  ctx ??= Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d", { willReadFrequently: true });
  if (!ctx) return css;
  ctx.clearRect(0, 0, 1, 1);
  ctx.fillStyle = "#000";
  ctx.fillStyle = css;
  ctx.fillRect(0, 0, 1, 1);
  const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
  return a >= 255 ? `rgb(${r}, ${g}, ${b})` : `rgba(${r}, ${g}, ${b}, ${+(a / 255).toFixed(3)})`;
}

function readTokens(): ChartTokens {
  const v = (n: string) => resolveColor(`var(--${n})`);
  const raw = (n: string) => getComputedStyle(document.documentElement).getPropertyValue(`--${n}`).trim();
  return {
    fg: v("foreground"),
    muted: v("muted-foreground"),
    subtle: v("subtle-foreground"),
    border: v("border"),
    grid: v("chart-grid"),
    axis: v("chart-axis"),
    card: v("card"),
    popover: v("popover"),
    popoverFg: v("popover-foreground"),
    primary: v("primary"),
    primarySoft: v("primary-soft"),
    coral: v("coral"),
    coralSoft: v("coral-soft"),
    palette: [1, 2, 3, 4, 5, 6, 7, 8].map((i) => v(`chart-${i}`)),
    heat: [0, 1, 2, 3, 4].map((i) => v(`heat-${i}`)),
    other: v("chart-other"),
    uncategorized: v("chart-uncategorized"),
    font: raw("font") || "Segoe UI, Microsoft YaHei UI, sans-serif",
    mono: raw("font-mono") || "Consolas, monospace",
    shadowPop: raw("shadow-pop") || "0 10px 32px -8px rgba(0,0,0,.22)",
  };
}

// ------------------------------------------------------------------ colour utilities

export function parseRgb(c: string): [number, number, number, number] {
  const s = c.trim();
  const hex = s.match(/^#([0-9a-f]{3,8})$/i);
  if (hex) {
    let h = hex[1];
    if (h.length === 3 || h.length === 4) h = [...h].map((x) => x + x).join("");
    const n = (i: number) => parseInt(h.slice(i, i + 2), 16);
    return [n(0), n(2), n(4), h.length >= 8 ? +(n(6) / 255).toFixed(3) : 1];
  }
  const m = s.match(/^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+%?))?\s*\)$/i);
  if (m) {
    const a = m[4] == null ? 1 : m[4].endsWith("%") ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
    return [+m[1], +m[2], +m[3], a];
  }
  if (typeof document === "undefined") return [0, 0, 0, 1];
  const r = resolveColor(s);
  return r === s ? [0, 0, 0, 1] : parseRgb(r);
}

/** t = 1 → a, t = 0 → b. Returns rgb() (alpha of the mix ignored when both opaque). */
export function mixColor(a: string, b: string, t: number): string {
  const x = parseRgb(a);
  const y = parseRgb(b);
  const k = Math.max(0, Math.min(1, t));
  const ch = (i: number) => Math.round(x[i] * k + y[i] * (1 - k));
  const al = x[3] * k + y[3] * (1 - k);
  return al >= 0.999 ? `rgb(${ch(0)}, ${ch(1)}, ${ch(2)})` : `rgba(${ch(0)}, ${ch(1)}, ${ch(2)}, ${+al.toFixed(3)})`;
}

export function alpha(c: string, a: number): string {
  const [r, g, b, a0] = parseRgb(c);
  return `rgba(${r}, ${g}, ${b}, ${+(a0 * a).toFixed(3)})`;
}

/** Text colour for labels drawn ON a filled shape (sunburst ring, session blocks): white on dark/saturated fills,
 *  near-black on light ones (amber, sky, dark-mode teal). */
export function onColor(bg: string): string {
  const [r, g, b] = parseRgb(bg);
  const lin = (c: number) => {
    const x = c / 255;
    return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
  };
  const L = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  return L > 0.3 ? "rgba(9, 9, 11, 0.86)" : "#ffffff";
}

// ------------------------------------------------------------------ theme object

export function chartTheme(): object {
  const t = tokens();
  const axisLabel = { color: t.subtle, fontSize: 11, margin: 6 };
  const valueAxis = {
    axisLine: { show: false },
    axisTick: { show: false },
    axisLabel,
    splitLine: { show: true, lineStyle: { color: t.grid, type: [3, 3], width: 1 } },
    splitNumber: 3,
  };
  return {
    color: t.palette,
    backgroundColor: "transparent",
    textStyle: { fontFamily: t.font, fontSize: 11, color: t.muted },
    animationDuration: 400,
    animationDurationUpdate: 400,
    animationEasing: "cubicOut",
    animationEasingUpdate: "cubicOut",
    grid: { left: 4, right: 4, top: 10, bottom: 2 },
    categoryAxis: {
      axisLine: { show: true, lineStyle: { color: t.border } },
      axisTick: { show: false },
      axisLabel: { ...axisLabel, hideOverlap: true },
      splitLine: { show: false },
    },
    valueAxis,
    timeAxis: valueAxis,
    logAxis: valueAxis,
    tooltip: {
      backgroundColor: t.popover,
      borderColor: t.border,
      borderWidth: 1,
      padding: [6, 8],
      textStyle: { color: t.popoverFg, fontSize: 12, fontFamily: t.font },
      extraCssText: `border-radius:6px;box-shadow:${t.shadowPop};line-height:1.45;z-index:80;`,
      appendTo: "body",
      transitionDuration: 0.12,
      hideDelay: 60,
      axisPointer: { lineStyle: { color: t.border, width: 1 }, shadowStyle: { color: alpha(t.fg, 0.05) } },
    },
    legend: { icon: "roundRect", itemWidth: 8, itemHeight: 8, itemGap: 12, textStyle: { color: t.muted, fontSize: 11 } },
    line: { symbol: "circle", symbolSize: 4, showSymbol: false, lineStyle: { width: 1.5 }, emphasis: { lineStyle: { width: 1.5 } } },
    bar: { barMaxWidth: 22, itemStyle: { borderRadius: [3, 3, 0, 0] } },
    pie: { itemStyle: { borderColor: t.card, borderWidth: 1 } },
    calendar: {
      splitLine: { show: false },
      itemStyle: { color: "transparent", borderColor: t.card, borderWidth: 2 },
      dayLabel: { color: t.subtle, fontSize: 10 },
      monthLabel: { color: t.subtle, fontSize: 10 },
      yearLabel: { show: false },
    },
    radar: {
      axisName: { color: t.subtle, fontSize: 10 },
      splitLine: { lineStyle: { color: t.grid } },
      splitArea: { show: false },
      axisLine: { lineStyle: { color: t.grid } },
    },
    visualMap: { show: false },
  };
}

// ------------------------------------------------------------------ events

export interface ChartEvent {
  componentType: string;
  seriesType?: string;
  seriesIndex: number;
  seriesId?: string;
  dataIndex: number;
  name: string;
  data: unknown;
  value: unknown;
  event?: MouseEvent;
}

// ------------------------------------------------------------------ categories

export interface CatMeta { id: number; name: string; color: string }
const HEX = /^#[0-9a-f]{6}([0-9a-f]{2})?$/i;

/** DB colour wins; invalid/empty → palette by position; id 0 → uncategorized token. */
export function colorForCategory(id: number, cats: CatMeta[]): string {
  if (id === 0) return tokens().uncategorized;
  const i = cats.findIndex((c) => c.id === id);
  if (i >= 0 && cats[i].color && (HEX.test(cats[i].color) || cats[i].color.startsWith("rgb"))) return cats[i].color;
  return palette()[Math.abs(i >= 0 ? i : id) % 8];
}

const catName = (id: number, cats: CatMeta[]) => (id === 0 ? "未分类" : cats.find((c) => c.id === id)?.name ?? "未分类");

/** [...state.categories, 未分类(id 0)] with resolved colours. Reactive. */
export function appCats(): CatMeta[] {
  const p = palette();
  return [
    ...state.categories.map((c, i) => ({ id: c.id, name: c.name, color: HEX.test(c.color) ? c.color : p[i % 8] })),
    { id: 0, name: "未分类", color: tokens().uncategorized },
  ];
}
export function webCats(): CatMeta[] {
  const p = palette();
  return [
    ...state.webCategories.map((c, i) => ({ id: c.id, name: c.name, color: HEX.test(c.color) ? c.color : p[i % 8] })),
    { id: 0, name: "未分类", color: tokens().uncategorized },
  ];
}

// ------------------------------------------------------------------ formatters

export const WEEKDAYS = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"];
export const WEEK_SHORT = ["一", "二", "三", "四", "五", "六", "日"];
export const pad2 = (n: number) => String(n).padStart(2, "0");
export const hourRange = (h: number, end = h + 1) => `${pad2(h)}:00–${pad2(end)}:00`;
/** Short duration for axes/chips: "2h 3m" / "10h" / "45m" / "8s". */
export const durShort = (s: number) => dur(s, true).replace(/^(\d+)小时$/, "$1h");
export const pct = (part: number, total: number) => (total > 0 ? Math.round((part / total) * 100) : 0);
/** Monday = 0. */
export const weekdayIndex = (d: Date) => (d.getDay() + 6) % 7;
export const todayYmd = () => ymd(today());
/** Fractional hour → "HH:mm". */
export const hhmm = (h: number) => {
  const m = Math.round(h * 60);
  return `${pad2(Math.floor(m / 60) % 25)}:${pad2(m % 60)}`;
};

/** "3月14日 周六" (adds "2025年" when not this year). */
export function dateTitle(s: string): string {
  const d = parseYmd(s);
  const base = `${d.getMonth() + 1}月${d.getDate()}日 ${weekdayName(d)}`;
  return d.getFullYear() === new Date().getFullYear() ? base : `${d.getFullYear()}年${base}`;
}

/** Value-axis settings for a seconds axis. Data stays in SECONDS; labels pick s/m/h. */
export function durAxis(
  maxSec: number,
  ticks = 3,
): { type: "value"; max: number; interval: number; axisLabel: { formatter: (v: number) => string } } {
  const unit = maxSec >= 7200 ? 3600 : maxSec >= 120 ? 60 : 1;
  const sym = unit === 3600 ? "h" : unit === 60 ? "m" : "s";
  const steps = unit === 3600 ? [0.5, 1, 2, 3, 4, 6, 8, 12, 24, 48, 100, 200, 500, 1000] : [1, 2, 5, 10, 15, 20, 30, 40, 60];
  const raw = Math.max(maxSec, unit) / unit / ticks;
  const step = steps.find((s) => s >= raw) ?? Math.ceil(raw);
  const interval = step * unit;
  return {
    type: "value",
    interval,
    max: Math.max(interval, Math.ceil(maxSec / interval) * interval),
    axisLabel: { formatter: (v: number) => (v === 0 ? "0" : `${+(v / unit).toFixed(1)}${sym}`) },
  };
}
/** A nice upper bound for a seconds scale. */
export const niceMax = (maxSec: number) => durAxis(maxSec).max;

/** Hour-of-day stacks: a bucket never exceeds one hour → 0–60m scale. When the busiest hour is under 30m
 *  (single app / single site, short days) the scale follows the data instead, so bars aren't flattened. */
export const hourAxis = (maxSec?: number) =>
  maxSec != null && maxSec < 1800
    ? durAxis(Math.max(60, maxSec))
    : {
        type: "value" as const,
        max: 3600,
        interval: 1200,
        axisLabel: { formatter: (v: number) => (v ? `${v / 60}m` : "0") },
      };
export const compactNum = (n: number) =>
  n >= 10000 ? `${+(n / 10000).toFixed(1)}万` : n >= 1000 ? `${+(n / 1000).toFixed(1)}k` : `${n}`;

// ------------------------------------------------------------------ heat pieces

export interface HeatPiece { min?: number; max?: number; gt?: number; lte?: number; color: string }
/** Piecewise visualMap pieces: 0 → heat-0; non-zero values split by quartiles → heat-1..4. */
export function heatPieces(values: number[]): HeatPiece[] {
  const h = heatRamp();
  const nz = values.filter((v) => v > 0).sort((a, b) => a - b);
  if (!nz.length) return [{ min: 0, max: 0, color: h[0] }];
  const q = (p: number) => nz[Math.min(nz.length - 1, Math.floor(p * nz.length))];
  const [q1, q2, q3] = [q(0.25), q(0.5), q(0.75)];
  const all: HeatPiece[] = [
    { min: 0, max: 0, color: h[0] },
    { gt: 0, lte: q1, color: h[1] },
    { gt: q1, lte: q2, color: h[2] },
    { gt: q2, lte: q3, color: h[3] },
    { gt: q3, color: h[4] },
  ];
  return all.filter((p, i, a) => i < 2 || (p.gt ?? 0) > (a[i - 1].gt ?? -1));
}
export function pieceColor(pieces: HeatPiece[], v: number): string {
  for (const p of pieces) {
    if (p.min != null && p.max != null && v >= p.min && v <= p.max) return p.color;
    if (p.gt != null && v > p.gt && (p.lte == null || v <= p.lte)) return p.color;
  }
  return pieces[pieces.length - 1]?.color ?? tokens().primary;
}

// ------------------------------------------------------------------ tooltip HTML helpers

export const esc = (s: string) =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
export const tipTitle = (t: string) =>
  `<div style="font-weight:600;margin-bottom:4px;color:var(--popover-foreground)">${esc(t)}</div>`;
export const tipSub = (t: string) => `<div style="font-size:11px;color:var(--muted-foreground);margin-top:2px">${esc(t)}</div>`;
/** One row: [dot] label ............ value (right-aligned, tabular). color null → no dot. */
export function tipRow(
  color: string | null,
  label: string,
  value: string,
  o: { strong?: boolean; muted?: boolean; valueColor?: string } = {},
): string {
  const dot = color ? `<i style="width:8px;height:8px;border-radius:2px;background:${color};flex:none"></i>` : "";
  return (
    `<div style="display:flex;align-items:center;gap:6px;min-width:150px;${o.muted ? "color:var(--muted-foreground);" : ""}">` +
    `${dot}<span style="flex:1;min-width:0;max-width:180px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(label)}</span>` +
    `<span style="margin-left:12px;font-variant-numeric:tabular-nums;${o.strong ? "font-weight:600;" : ""}${o.valueColor ? `color:${o.valueColor};` : ""}">${esc(value)}</span></div>`
  );
}
export const tipDivider = () => `<div style="height:1px;background:var(--border);margin:4px 0"></div>`;
export const tip = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join("");

/** Category rows (desc), at most `cap`; the rest folded into a muted「其他 N 项」row. */
export function tipCatRows(rows: { color: string; name: string; value: number }[], fmt: (v: number) => string = durShort, cap = 8): string {
  const sorted = rows.filter((r) => r.value > 0).sort((a, b) => b.value - a.value);
  const head = sorted.slice(0, cap).map((r) => tipRow(r.color, r.name, fmt(r.value)));
  const rest = sorted.slice(cap);
  if (rest.length) head.push(tipRow(null, `其他 ${rest.length} 项`, fmt(rest.reduce((s, r) => s + r.value, 0)), { muted: true }));
  return head.join("");
}

// ------------------------------------------------------------------ shared data types

export interface HierLeaf { id: number; name: string; value: number; iconFile?: string }
export interface HierGroup { id: number; name: string; color: string; children: HierLeaf[] }
export interface DonutItem { id: number; name: string; value: number; color: string }
export interface DivergingRow { id: number; name: string; iconFile: string; current: number; previous: number }

// ------------------------------------------------------------------ data shapers

function hierFrom<T>(
  list: T[],
  cats: CatMeta[],
  top: number,
  pick: (x: T) => { id: number; name: string; value: number; iconFile: string; cat: number },
): HierGroup[] {
  const rows = list.map(pick).filter((r) => r.value > 0).sort((a, b) => b.value - a.value);
  const groups = new Map<number, HierGroup>();
  const other = new Map<number, number>();
  rows.forEach((r, i) => {
    let g = groups.get(r.cat);
    if (!g) groups.set(r.cat, (g = { id: r.cat, name: catName(r.cat, cats), color: colorForCategory(r.cat, cats), children: [] }));
    if (i < top) g.children.push({ id: r.id, name: r.name, value: r.value, iconFile: r.iconFile });
    else other.set(r.cat, (other.get(r.cat) ?? 0) + r.value);
  });
  for (const [cat, v] of other) groups.get(cat)!.children.push({ id: -1 - cat, name: "其他", value: v });
  const total = (g: HierGroup) => g.children.reduce((s, c) => s + c.value, 0);
  return [...groups.values()]
    .filter((g) => g.children.length)
    .map((g) => ({ ...g, children: g.children.sort((a, b) => (a.id < 0 ? 1 : b.id < 0 ? -1 : b.value - a.value)) }))
    .sort((a, b) => total(b) - total(a));
}

/** Top `top` apps grouped by category; the rest folded into one "其他" leaf (id -1 - categoryId) per category. */
export function hierFromApps(list: AppUsage[], cats: CatMeta[], top = 30): HierGroup[] {
  return hierFrom(list, cats, top, (u) => ({
    id: u.app.id,
    name: displayName(u.app),
    value: u.seconds,
    iconFile: u.app.iconFile,
    cat: u.app.categoryId,
  }));
}
export function hierFromSites(list: SiteUsage[], cats: CatMeta[], top = 30): HierGroup[] {
  return hierFrom(list, cats, top, (u) => ({
    id: u.site.id,
    name: siteName(u.site),
    value: u.seconds,
    iconFile: u.site.iconFile,
    cat: u.site.categoryId,
  }));
}
/** insights.categoryApps → groups (no "其他"; already top-N per category). */
export function hierFromLinks(links: CategoryAppLink[], cats: CatMeta[]): HierGroup[] {
  return hierFrom(links, cats, Number.MAX_SAFE_INTEGER, (l) => ({
    id: l.app.id,
    name: displayName(l.app),
    value: l.seconds,
    iconFile: l.app.iconFile,
    cat: l.categoryId,
  }));
}
export const compareRows = (list: AppCompare[]): DivergingRow[] =>
  list.map((c) => ({ id: c.app.id, name: displayName(c.app), iconFile: c.app.iconFile, current: c.current, previous: c.previous }));

/** Sum of each CategoryBucket (for KPI sparklines). */
export const bucketTotals = (b: CategoryBucket[]) => b.map((x) => x.values.reduce((s, [, v]) => s + v, 0));

/** Daily CategoryBuckets of one year → 12 month buckets ("yyyy-MM-01 00:00:00"). */
export function toMonthBuckets(daily: CategoryBucket[]): CategoryBucket[] {
  if (!daily.length) return [];
  const year = daily[0].time.slice(0, 4);
  const months = Array.from({ length: 12 }, () => new Map<number, number>());
  for (const b of daily) {
    const m = Number(b.time.slice(5, 7)) - 1;
    if (b.time.slice(0, 4) !== year || m < 0 || m > 11) continue;
    for (const [id, v] of b.values) months[m].set(id, (months[m].get(id) ?? 0) + v);
  }
  return months.map((m, i) => ({ time: `${year}-${pad2(i + 1)}-01 00:00:00`, values: [...m.entries()] as [number, number][] }));
}

/** Sum equal chunks so length <= maxPoints. */
export function downsample(values: number[], maxPoints: number): number[] {
  if (values.length <= maxPoints || maxPoints < 1) return values.slice();
  const chunk = Math.ceil(values.length / maxPoints);
  const out: number[] = [];
  for (let i = 0; i < values.length; i += chunk) out.push(values.slice(i, i + chunk).reduce((s, v) => s + v, 0));
  return out;
}

/** PageVisit[] → 168 zero-filled PunchCells (Monday = 0). */
export function punchFromVisits(visits: PageVisit[]): PunchCell[] {
  const cells: PunchCell[] = [];
  for (let w = 0; w < 7; w++) for (let h = 0; h < 24; h++) cells.push({ weekday: w, hour: h, seconds: 0 });
  for (const v of visits) {
    const d = parseYmd(v.logTime);
    const h = Number(v.logTime.slice(11, 13)) || 0;
    cells[weekdayIndex(d) * 24 + Math.min(23, h)].seconds += v.seconds;
  }
  return cells;
}
export function hoursFromVisits(visits: PageVisit[]): number[] {
  const out = new Array(24).fill(0);
  for (const v of visits) out[Math.min(23, Number(v.logTime.slice(11, 13)) || 0)] += v.seconds;
  return out;
}

/** At most `max` items (largest first), the rest folded into {id:-1, name:"其他"}. */
export function collapseOther(items: DonutItem[], max = 6): DonutItem[] {
  const s = items.filter((i) => i.value > 0).sort((a, b) => b.value - a.value);
  if (s.length <= max) return s;
  const head = s.slice(0, max - 1);
  const rest = s.slice(max - 1).reduce((a, i) => a + i.value, 0);
  return [...head, { id: -1, name: "其他", value: rest, color: tokens().other }];
}

/** Histogram bucket label from minSec/maxSec: <10秒 · 10–30秒 · 30秒–1分 · … · ≥30分. */
export function bucketLabelZh(b: Pick<DurationBucket, "minSec" | "maxSec">): string {
  const unit = (s: number) => (s < 60 ? "秒" : "分");
  const num = (s: number) => (s < 60 ? s : +(s / 60).toFixed(1));
  const f = (s: number) => `${num(s)}${unit(s)}`;
  if (b.minSec === 0 && b.maxSec != null) return `<${f(b.maxSec)}`;
  if (b.maxSec == null) return `≥${f(b.minSec)}`;
  return unit(b.minSec) === unit(b.maxSec) ? `${num(b.minSec)}–${f(b.maxSec)}` : `${f(b.minSec)}–${f(b.maxSec)}`;
}

// ------------------------------------------------------------------ bucket labels

export function bucketLabel(time: string, kind: SeriesKind, period?: Period): string {
  if (kind === "hour") return `${Number(time.slice(11, 13))}`;
  if (kind === "month") return `${Number(time.slice(5, 7))}月`;
  const d = parseYmd(time);
  return period === "week" ? weekdayName(d) : `${d.getDate()}`;
}

export function tooltipTitle(time: string, kind: SeriesKind): string {
  if (kind === "hour") return hourRange(Number(time.slice(11, 13)));
  if (kind === "month") return `${time.slice(0, 4)}年${Number(time.slice(5, 7))}月`;
  return dateTitle(time);
}

/** Index of the bucket containing "now" (-1 if none). */
export function nowIndex(times: string[], kind: SeriesKind): number {
  void minuteTick.value;
  const n = new Date();
  const d = ymd(n);
  if (kind === "hour") return times.findIndex((t) => t.slice(0, 10) === d && Number(t.slice(11, 13)) === n.getHours());
  if (kind === "month") return times.findIndex((t) => t.slice(0, 7) === ym(n));
  return times.findIndex((t) => t.slice(0, 10) === d);
}
/** True when the bucket starts after now. */
export function isFuture(time: string, kind: SeriesKind): boolean {
  const n = new Date();
  if (kind === "hour") {
    const d = time.slice(0, 10);
    const td = ymd(n);
    return d > td || (d === td && Number(time.slice(11, 13)) > n.getHours());
  }
  if (kind === "month") return time.slice(0, 7) > ym(n);
  return time.slice(0, 10) > ymd(n);
}

// ------------------------------------------------------------------ period bar builder

export function periodBarOption(o: {
  buckets: Bucket[];
  kind: SeriesKind;
  period?: Period;
  color?: string;
  avg?: boolean;
  highlight?: number | null;
}): EChartsCoreOption {
  const t = tokens();
  void minuteTick.value;
  const color = o.color ? (o.color.startsWith("rgb") || o.color.startsWith("#") ? o.color : resolveColor(o.color)) : t.primary;
  const { buckets, kind } = o;
  const max = Math.max(0, ...buckets.map((b) => b.seconds));
  const past = buckets.filter((b) => !isFuture(b.time, kind));
  const avg = past.length ? past.reduce((s, b) => s + b.seconds, 0) / past.length : 0;
  const hl = o.highlight;
  const data = buckets.map((b, i) => ({
    value: b.seconds,
    itemStyle: {
      color: hl != null && hl !== i ? alpha(color, 0.45) : color,
      opacity: isFuture(b.time, kind) ? 0 : 1,
    },
  }));
  const avgLabel = (kind === "day" ? "日均 " : "均 ") + durShort(avg);
  return {
    // Average label sits outside the plot in a right gutter (inside, it overlaps the last bar when that bar is tall).
    // Gutter sized to the label (10px font: CJK ≈10px, ASCII ≈6px) so "日均 2h 26m" isn't clipped.
    grid: {
      left: 4,
      right: o.avg && avg > 0 ? Math.max(46, 10 + [...avgLabel].reduce((w, c) => w + (c.charCodeAt(0) > 255 ? 10 : 6), 0)) : 4,
      top: 14,
      bottom: 2,
    },
    xAxis: {
      type: "category",
      data: buckets.map((b) => bucketLabel(b.time, kind, o.period)),
      axisLabel: { interval: kind === "hour" ? 2 : "auto" },
    },
    yAxis: kind === "hour" ? hourAxis(Math.max(max, avg)) : durAxis(Math.max(max, avg)),
    tooltip: {
      trigger: "axis",
      axisPointer: { type: "shadow" },
      formatter: (ps: any) => {
        const p = Array.isArray(ps) ? ps[0] : ps;
        const b = buckets[p?.dataIndex];
        if (!b) return "";
        const diff = avg > 0 ? Math.round(((b.seconds - avg) / avg) * 100) : null;
        return tip(
          tipTitle(tooltipTitle(b.time, kind)),
          tipRow(color, "时长", dur(b.seconds)),
          o.avg && diff != null && tipSub(`比${kind === "day" ? "日均" : "平均"} ${diff >= 0 ? "+" : ""}${diff}%`),
        );
      },
    },
    series: [
      {
        type: "bar",
        data,
        barMaxWidth: kind === "hour" ? 14 : 22,
        itemStyle: { borderRadius: [3, 3, 0, 0] },
        showBackground: true,
        backgroundStyle: { color: alpha(t.fg, 0.035), borderRadius: [3, 3, 0, 0] },
        emphasis: { itemStyle: { opacity: 0.85 } },
        markLine:
          o.avg && avg > 0
            ? {
                silent: true,
                symbol: "none",
                lineStyle: { color: t.axis, type: [4, 3], width: 1 },
                label: { position: "end", distance: 4, color: t.muted, fontSize: 10, formatter: avgLabel },
                data: [{ yAxis: avg }],
              }
            : undefined,
      },
    ],
  };
}

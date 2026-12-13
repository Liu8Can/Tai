// Data fetching for the insight engine. Spec: app/design/03-insights.md §2.
import { api } from "../../lib/api";
import { insights } from "../../lib/insights";
import { state } from "../../lib/store";
import { addDays, parseYmd, today, weekStart, ymd } from "../../lib/time";
import { emptyInsightInput, type AppInsightInput, type InsightInput, type RangeKind } from "./insightRules";

export type InsightScopeFilter = "all" | "app" | "web";

const sd = (date: string, n: number) => ymd(addDays(parseYmd(date), n));

/** Resolves to the value, or `fallback` when the call rejects / is skipped. */
async function settle<T>(p: Promise<T> | null, fallback: T): Promise<T> {
  if (!p) return fallback;
  try {
    const v = await p;
    return (v ?? fallback) as T;
  } catch {
    return fallback;
  }
}

export async function fetchInsightInput(
  kind: RangeKind,
  opts?: { anchor?: Date; scope?: InsightScopeFilter },
): Promise<InsightInput> {
  const scope = opts?.scope ?? "all";
  const t = today();
  const tStr = ymd(t);
  const anchor = opts?.anchor ? new Date(opts.anchor.getFullYear(), opts.anchor.getMonth(), opts.anchor.getDate()) : t;
  const mon = ymd(weekStart(anchor));
  const sun = sd(mon, 6);
  const refDay = kind === "day" ? ymd(anchor) : sun < tStr ? sun : tStr;
  const isCurrent = refDay === tStr;
  const now = isCurrent ? new Date() : (() => {
    const d = parseYmd(refDay);
    d.setHours(23, 59, 59);
    return d;
  })();

  const day = kind === "day";
  const range = day ? { start: refDay, end: refDay } : { start: mon, end: sun };
  const prevRange = day ? { start: sd(refDay, -1), end: sd(refDay, -1) } : { start: sd(mon, -7), end: sd(sun, -7) };
  const prevSameEnd = day ? sd(refDay, -1) : sd(refDay, -7);
  const cmpCur = day ? { start: sd(refDay, -6), end: refDay } : { start: mon, end: refDay };
  const cmpPrev = day ? { start: sd(refDay, -13), end: sd(refDay, -7) } : { start: sd(mon, -7), end: sd(refDay, -7) };

  const webEnabled = state.config?.General.IsWebEnabled ?? true;
  const wantApp = scope !== "web";
  const wantWeb = scope !== "app" && webEnabled;
  const wantCoverage = scope !== "app";
  const a = <T>(f: () => Promise<T>) => (wantApp ? f() : null);
  const w = <T>(f: () => Promise<T>) => (wantWeb ? f() : null);
  const secs = (b: { seconds: number }[]) => b.map((x) => x.seconds);

  const [
    hourly,
    prevHourly,
    punch,
    daily28,
    rhythm28,
    profile28,
    focusBlocks,
    compare,
    apps,
    categoryTotals,
    newApps,
    streaks,
    webSummary,
    sites,
    prevSites,
    coverage,
    histogram,
    topPages,
    webHours,
  ] = await Promise.all([
    settle(api.appSeries("hour", refDay, refDay).then(secs), [] as number[]),
    settle(a(() => api.appSeries("hour", prevSameEnd, prevSameEnd).then(secs)), [] as number[]),
    settle(day ? null : a(() => insights.punchcard(range.start, refDay)), []),
    settle(api.appSeries("day", sd(refDay, -27), refDay), []),
    settle(a(() => insights.dailyRhythm(sd(refDay, -27), refDay)), []),
    settle(a(() => insights.hourProfile(sd(refDay, -28), sd(refDay, -1))), [] as number[]),
    settle(a(() => insights.focusBlocks(range.start, refDay)), []),
    settle(a(() => insights.periodCompare(cmpCur.start, cmpCur.end, cmpPrev.start, cmpPrev.end, 12)), []),
    settle(a(() => api.appUsage(range.start, refDay, 10)), []),
    settle(a(() => api.categoryTotals(range.start, refDay)), []),
    settle(a(() => insights.newApps(ymd(weekStart(parseYmd(refDay))), refDay)), []),
    settle(isCurrent ? a(() => insights.topStreaks(8)) : null, []),
    settle(w(() => api.webSummary(range.start, refDay, prevRange.start, prevSameEnd)), null),
    settle(w(() => api.siteUsage(range.start, refDay, 30)), []),
    settle(w(() => api.siteUsage(prevRange.start, prevSameEnd, 50)), []),
    settle(wantCoverage ? insights.webCoverage(range.start, refDay) : null, null),
    settle(w(() => insights.webDurationHistogram(range.start, refDay)), []),
    settle(w(() => insights.topPages(range.start, refDay, 200)), []),
    settle(w(() => insights.webHours(range.start, refDay)), []),
  ]);

  return {
    ...emptyInsightInput(kind),
    kind,
    isCurrent,
    now,
    refDay,
    range,
    prevRange,
    prevSameEnd,
    compareLabel: day ? "前 7 天" : "上周同期",
    prevLabel: day ? "昨天" : "上周同期",
    periodLabel: day ? (isCurrent ? "今天" : "当天") : isCurrent ? "本周" : "这一周",
    hourly,
    prevHourly,
    punch,
    daily28,
    rhythm28,
    profile28,
    focusBlocks,
    compare,
    apps,
    categoryTotals,
    categories: state.categories,
    newApps,
    streaks,
    webEnabled,
    webSummary,
    sites,
    prevSites,
    coverage,
    histogram,
    topPages,
    webHours,
  };
}

export async function fetchAppInsightInput(appId: number, opts?: { anchor?: Date }): Promise<AppInsightInput> {
  const refDay = ymd(opts?.anchor ?? today());
  const ws = sd(refDay, -27);
  const [app, streak, profile, daily14, categoryTotals, categoryApps] = await Promise.all([
    settle(api.app(appId), null),
    settle(insights.appStreak(appId), null),
    settle(insights.hourProfile(ws, refDay, appId), [] as number[]),
    settle(api.appSeries("day", sd(refDay, -13), refDay, appId), []),
    settle(api.categoryTotals(ws, refDay), []),
    settle(insights.categoryApps(ws, refDay, 50), []),
  ]);
  return { refDay, app, streak, profile, daily14, categoryTotals, categoryApps, categories: state.categories };
}

// Small helpers local to the Overview page (date windows, trend bucketing, delta text).
import { addDays, parseYmd, today, weekStart, ymd } from "../../lib/time";

export type Mode = "day" | "week";

export interface OverviewRanges {
  /** Current range (yyyy-MM-dd, inclusive). Week = Monday..Sunday (may extend into the future). */
  start: string;
  end: string;
  /** Previous comparable range (yesterday / last week). */
  prevStart: string;
  prevEnd: string;
  /** Trend window for sparklines, ending today: 14 days (day) / 8 weeks (week). */
  trendStart: string;
  trendEnd: string;
  /** Number of sparkline points (14 / 8) and days per point (1 / 7). */
  points: number;
  size: number;
  today: string;
  /** Days of the current range, Monday first in week mode. */
  days: string[];
}

export function overviewRanges(mode: Mode, t: Date = today()): OverviewRanges {
  const ts = ymd(t);
  if (mode === "day") {
    const y = ymd(addDays(t, -1));
    return {
      start: ts,
      end: ts,
      prevStart: y,
      prevEnd: y,
      trendStart: ymd(addDays(t, -13)),
      trendEnd: ts,
      points: 14,
      size: 1,
      today: ts,
      days: [ts],
    };
  }
  const ws = weekStart(t);
  return {
    start: ymd(ws),
    end: ymd(addDays(ws, 6)),
    prevStart: ymd(addDays(ws, -7)),
    prevEnd: ymd(addDays(ws, -1)),
    trendStart: ymd(addDays(ws, -49)),
    trendEnd: ts,
    points: 8,
    size: 7,
    today: ts,
    days: Array.from({ length: 7 }, (_, i) => ymd(addDays(ws, i))),
  };
}

const DAY_MS = 86400000;
const dayDiff = (a: string, b: string) => Math.round((parseYmd(a).getTime() - parseYmd(b).getTime()) / DAY_MS);

/** Groups dated items into the trend points of `r` and reduces each group to one number. */
export function trendOf<T extends { date: string }>(r: OverviewRanges, items: T[], reduce: (xs: T[]) => number): number[] {
  const groups: T[][] = Array.from({ length: r.points }, () => []);
  for (const it of items) {
    const k = Math.floor(dayDiff(it.date, r.trendStart) / r.size);
    if (k >= 0 && k < r.points) groups[k].push(it);
  }
  return groups.map(reduce);
}

export const sumBy = <T>(xs: T[], f: (x: T) => number) => xs.reduce((s, x) => s + f(x), 0);

/** Hour label "09:00". */
export const hh2 = (h: number) => `${String(h).padStart(2, "0")}:00`;

export function greeting(h = new Date().getHours()): string {
  return h < 6 ? "夜深了" : h < 11 ? "早上好" : h < 13 ? "中午好" : h < 18 ? "下午好" : "晚上好";
}

export function todayMeta(t: Date = today()): string {
  const w = ["日", "一", "二", "三", "四", "五", "六"][t.getDay()];
  return `今天是 ${t.getMonth() + 1}月${t.getDate()}日 周${w}`;
}

/** Period words for UI copy. `back` = the current period has no records yet (e.g. just after midnight / early
 *  Monday), so the page shows the previous one (yesterday / last week) instead. */
export interface PeriodWords {
  /** 今日 / 昨日 / 本周 */
  cur: string;
  /** 今天 / 昨天 / 本周 */
  noun: string;
  /** 昨天 / 前天 / 上周 */
  prev: string;
}
export function wordsOf(mode: Mode, back = false): PeriodWords {
  if (mode === "week") return back ? { cur: "上周", noun: "上周", prev: "上上周" } : { cur: "本周", noun: "本周", prev: "上周" };
  return back ? { cur: "昨日", noun: "昨天", prev: "前天" } : { cur: "今日", noun: "今天", prev: "昨天" };
}

/** Anchor day of the previous period: yesterday (day) / last Sunday (week). */
export function backAnchor(mode: Mode, t: Date = today()): Date {
  return mode === "day" ? addDays(t, -1) : addDays(weekStart(t), -1);
}

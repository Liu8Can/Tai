// Date helpers. All dates are local; the backend speaks `yyyy-MM-dd`.

export type Period = "day" | "week" | "month" | "year";

const pad = (n: number) => String(n).padStart(2, "0");

export function ymd(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
export function ym(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}
export function hourKey(d: Date, h: number): string {
  return `${ymd(d)} ${pad(h)}:00:00`;
}
export function parseYmd(s: string): Date {
  const [y, m, d] = s.slice(0, 10).split("-").map(Number);
  return new Date(y, m - 1, d);
}
export function today(): Date {
  const n = new Date();
  return new Date(n.getFullYear(), n.getMonth(), n.getDate());
}
export function addDays(d: Date, n: number): Date {
  const r = new Date(d);
  r.setDate(r.getDate() + n);
  return r;
}
export function addMonths(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth() + n, 1);
}
export function sameDay(a: Date, b: Date) {
  return a.getTime() === b.getTime();
}

/** Monday-based week start, same as the C# version. */
export function weekStart(d: Date): Date {
  const day = (d.getDay() + 6) % 7;
  return addDays(d, -day);
}

export interface Range { start: Date; end: Date }

export function rangeOf(p: Period, anchor: Date): Range {
  switch (p) {
    case "day":
      return { start: anchor, end: anchor };
    case "week": {
      const s = weekStart(anchor);
      return { start: s, end: addDays(s, 6) };
    }
    case "month":
      return { start: new Date(anchor.getFullYear(), anchor.getMonth(), 1), end: new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0) };
    case "year":
      return { start: new Date(anchor.getFullYear(), 0, 1), end: new Date(anchor.getFullYear(), 11, 31) };
  }
}

export function shift(p: Period, anchor: Date, n: number): Date {
  switch (p) {
    case "day":
      return addDays(anchor, n);
    case "week":
      return addDays(anchor, 7 * n);
    case "month":
      return addMonths(anchor, n);
    case "year":
      return new Date(anchor.getFullYear() + n, 0, 1);
  }
}

export function previousRange(p: Period, anchor: Date): Range {
  return rangeOf(p, shift(p, anchor, -1));
}

export const MIN_DATE = new Date(2020, 0, 1);

export function canShift(p: Period, anchor: Date, n: number): boolean {
  const r = rangeOf(p, shift(p, anchor, n));
  return r.end >= MIN_DATE && r.start <= today();
}

const WEEK = ["一", "二", "三", "四", "五", "六", "日"];

export function periodLabel(p: Period, anchor: Date): string {
  const t = today();
  switch (p) {
    case "day":
      if (sameDay(anchor, t)) return "今天";
      if (sameDay(anchor, addDays(t, -1))) return "昨天";
      return `${anchor.getFullYear()}年${anchor.getMonth() + 1}月${anchor.getDate()}日 周${WEEK[(anchor.getDay() + 6) % 7]}`;
    case "week": {
      const r = rangeOf("week", anchor);
      if (sameDay(r.start, weekStart(t))) return "本周";
      if (sameDay(r.start, addDays(weekStart(t), -7))) return "上周";
      return `${r.start.getMonth() + 1}月${r.start.getDate()}日 - ${r.end.getMonth() + 1}月${r.end.getDate()}日`;
    }
    case "month":
      return `${anchor.getFullYear()}年${anchor.getMonth() + 1}月`;
    case "year":
      return `${anchor.getFullYear()}年`;
  }
}

export const weekdayName = (d: Date) => `周${WEEK[(d.getDay() + 6) % 7]}`;

/** `1小时 23分`, `45分 10秒`, `8秒`. */
export function dur(sec: number, short = false): string {
  sec = Math.max(0, Math.round(sec));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) return short ? (m ? `${h}h ${m}m` : `${h}h`) : m === 0 ? `${h}小时` : `${h}小时 ${m}分`;
  if (m > 0) return short ? `${m}m` : s && m < 10 ? `${m}分 ${s}秒` : `${m}分钟`;
  return short ? `${s}s` : `${s}秒`;
}

/** Hours with one decimal for chart axes. */
export const hours = (sec: number) => Math.round((sec / 3600) * 10) / 10;
export const minutes = (sec: number) => Math.round(sec / 60);

/** `+12%` / `-5%` / null when there is nothing to compare with. */
export function change(cur: number, prev: number): number | null {
  if (prev <= 0) return cur > 0 ? null : 0;
  return Math.round(((cur - prev) / prev) * 100);
}

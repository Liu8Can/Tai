// Auto insight engine (pure). Spec: app/design/03-insights.md.
// No side effects, no network, no store access; every rule self-gates and returns null when it has nothing to say.
import type { App, AppUsage, Bucket, Category, CategoryTotal, SiteUsage, WebSite, WebSummary } from "../../lib/api";
import type {
  AppCompare,
  AppStreak,
  CategoryAppLink,
  DayRhythm,
  DurationBucket,
  FocusBlock,
  NewApp,
  PunchCell,
  TopPage,
  WebCoverage,
  WebHour,
} from "../../lib/insights";
import { addDays, dur, parseYmd, weekStart, ymd } from "../../lib/time";

export type RangeKind = "day" | "week";
export type InsightTone = "positive" | "neutral" | "warning";
export type InsightScope = "app" | "web";
/** Names that already exist in components/Icon.vue (do not depend on new glyphs). */
export type InsightIcon =
  | "zap"
  | "trend"
  | "clock"
  | "pause"
  | "moon"
  | "sun"
  | "grid"
  | "layers"
  | "folder"
  | "plus"
  | "calendar"
  | "app"
  | "globe"
  | "eye"
  | "list"
  | "link"
  | "monitor"
  | "chart"
  | "info"
  | "check";

export type InsightId =
  | "app.peakHour"
  | "app.vsPrev"
  | "app.vsTypical"
  | "app.longestFocus"
  | "app.noBreak"
  | "app.lateNight"
  | "app.firstStart"
  | "app.lastEnd"
  | "app.weekendBalance"
  | "app.categoryTop"
  | "app.uncategorized"
  | "app.newApps"
  | "app.streak"
  | "app.riser"
  | "app.faller"
  | "app.topShare"
  | "web.coverage"
  | "web.deepRead"
  | "web.skimming"
  | "web.countVsTime"
  | "web.share"
  | "web.siteRiser"
  | "web.peakHour"
  | "detail.streak"
  | "detail.typicalHours"
  | "detail.categoryShare"
  | "detail.trend";

export interface InsightCard {
  id: InsightId;
  tone: InsightTone;
  icon: InsightIcon;
  /** ≤ 6 汉字 */
  title: string;
  /** Short big figure: "14:00", "+32%", "3h 20m", "5 天" */
  value?: string;
  /** One sentence, rendered with a 2-line clamp. */
  detail: string;
  /** vue-router path without '#'. */
  route?: string;
  actionLabel?: string;
  media?: { kind: "app" | "site"; iconFile: string };
  trend?: "up" | "down";
  /** 0..100 after clamp+round */
  score: number;
  scope: InsightScope;
  group: string;
}

export interface DateSpan {
  start: string;
  end: string;
}

export interface InsightInput {
  kind: RangeKind;
  isCurrent: boolean;
  now: Date;
  refDay: string;
  range: DateSpan;
  prevRange: DateSpan;
  prevSameEnd: string;
  compareLabel: string;
  prevLabel: string;
  periodLabel: string;
  // apps
  hourly: number[];
  prevHourly: number[];
  punch: PunchCell[];
  daily28: Bucket[];
  rhythm28: DayRhythm[];
  profile28: number[];
  focusBlocks: FocusBlock[];
  compare: AppCompare[];
  apps: AppUsage[];
  categoryTotals: CategoryTotal[];
  categories: Category[];
  newApps: NewApp[];
  streaks: AppStreak[];
  // web
  webEnabled: boolean;
  webSummary: WebSummary | null;
  sites: SiteUsage[];
  prevSites: SiteUsage[];
  coverage: WebCoverage | null;
  histogram: DurationBucket[];
  topPages: TopPage[];
  webHours: WebHour[];
}

export interface AppInsightInput {
  refDay: string;
  app: App | null;
  streak: AppStreak | null;
  profile: number[];
  daily14: Bucket[];
  categoryTotals: CategoryTotal[];
  categoryApps: CategoryAppLink[];
  categories: Category[];
}

export type InsightPlacement = "overview" | "apps" | "web";

// ------------------------------------------------------------------ helpers

const appName = (a: App) => a.alias || a.description || a.name;
const siteLabel = (s: WebSite) => s.alias || s.title || s.domain;
const hh = (h: number) => `${h}:00`;
const span = (s: number, e: number) => `${s}:00–${e}:00`;
const signedPct = (p: number) => `${p > 0 ? "+" : ""}${p}%`;
const pct = (a: number, b: number) => Math.round(((a - b) / b) * 100);
const share = (a: number, b: number) => (b > 0 ? a / b : 0);
const p100 = (x: number) => Math.round(x * 100);
const clip = (s: string, n = 22) => (s.length > n ? s.slice(0, n - 1) + "…" : s);
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const clamp = (x: number, a = 0, b = 100) => Math.min(b, Math.max(a, x));
const WEEK = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"];
const dowOf = (date: string) => (parseYmd(date).getDay() + 6) % 7;
const shiftDay = (date: string, n: number) => ymd(addDays(parseYmd(date), n));
const dayKey = (b: Bucket) => b.time.slice(0, 10);
/** 8 → "8", 8.5 → "8.5" */
const num = (x: number) => (Number.isInteger(x) ? `${x}` : `${Math.round(x * 10) / 10}`);
/** Short duration for parenthetical figures; 0 reads as "未使用" rather than "0秒". */
const ds = (x: number) => (x > 0 ? dur(x, true) : "未使用");
const moreLess = (d: number) => (d > 0 ? "多" : "少");
const names = (xs: { app: App }[], k: number) =>
  xs
    .slice(0, k)
    .map((x) => appName(x.app))
    .join("、");
const mdText = (date: string) => {
  const d = parseYmd(date);
  return `${d.getMonth() + 1}月${d.getDate()}日`;
};

const SYSTEM_PROCESSES = new Set([
  "explorer",
  "searchhost",
  "searchapp",
  "shellexperiencehost",
  "startmenuexperiencehost",
  "applicationframehost",
  "textinputhost",
  "lockapp",
  "dwm",
  "taskmgr",
  "systemsettings",
  "tai",
  "rundll32",
  "consent",
  "sihost",
  "ctfmon",
]);
const isSystem = (a: App) => SYSTEM_PROCESSES.has(a.name.toLowerCase().replace(/\.exe$/, ""));

function card(c: Omit<InsightCard, "score"> & { score: number }): InsightCard {
  return { ...c, score: Math.round(clamp(c.score)) };
}

// ------------------------------------------------------------------ derived

interface Derived {
  day: boolean;
  /** Monday of the refDay week (yyyy-MM-dd). */
  mon: string;
  appTotal: number;
  hourTotals: number[];
  appPeakHour: number;
  elapsedSec: number;
  H: number;
  frac: number;
  /** Sum of daily28 seconds for from <= day <= to. */
  daySum: (from: string, to: string) => number;
}

function derive(i: InsightInput): Derived {
  const day = i.kind === "day";
  const mon = ymd(weekStart(parseYmd(i.refDay)));
  const daySum = (from: string, to: string) => {
    let s = 0;
    for (const b of i.daily28) {
      const k = dayKey(b);
      if (k >= from && k <= to) s += b.seconds;
    }
    return s;
  };
  const appTotal = daySum(i.range.start, i.refDay);
  let hourTotals = new Array(24).fill(0) as number[];
  if (day) {
    if (i.hourly.length === 24) hourTotals = i.hourly.slice();
  } else if (i.punch.length === 168) {
    for (const c of i.punch) if (c.hour >= 0 && c.hour < 24) hourTotals[c.hour] += c.seconds;
  }
  let appPeakHour = -1;
  let best = 0;
  hourTotals.forEach((v, h) => {
    if (v > best) {
      best = v;
      appPeakHour = h;
    }
  });
  const H = i.isCurrent ? i.now.getHours() : 23;
  const frac = i.isCurrent ? i.now.getMinutes() / 60 : 1;
  const elapsedSec = i.isCurrent ? i.now.getMinutes() * 60 + i.now.getSeconds() : 3600;
  return { day, mon, appTotal, hourTotals, appPeakHour, elapsedSec, H, frac, daySum };
}

/** sum(xs[0..H-1]) + xs[H] * frac (xs must have 24 entries). */
const toNow = (xs: number[], H: number, frac: number) => sum(xs.slice(0, H)) + (xs[H] ?? 0) * frac;

type Rule = (i: InsightInput, d: Derived) => InsightCard | null;

// ------------------------------------------------------------------ app rules

const peakHour: Rule = (i, d) => {
  const h = d.appPeakHour;
  if (h < 0) return null;
  const peak = d.hourTotals[h];
  const tot = sum(d.hourTotals);
  if (tot < 1800 || peak < (d.day ? 900 : 1800)) return null;
  const s = share(peak, tot);
  return card({
    id: "app.peakHour",
    tone: "neutral",
    icon: "zap",
    title: "高峰时段",
    value: hh(h),
    detail: d.day
      ? `${span(h, h + 1)} 最投入，用了 ${dur(peak)}，占${i.periodLabel}的 ${p100(s)}%。`
      : `${i.periodLabel} ${span(h, h + 1)} 最活跃，累计 ${dur(peak)}（${p100(s)}%）。`,
    score: 30 + Math.min(20, p100(s) / 2),
    scope: "app",
    group: "rhythm",
  });
};

/** Current-period usage up to "now" (day mode), used by vsPrev / vsTypical. */
function dayCur(i: InsightInput, d: Derived): number | null {
  if (i.hourly.length !== 24) return null;
  // hourly[H] is counted fully: it only holds the elapsed part of the current hour
  return toNow(i.hourly, d.H, 1);
}

const vsPrev: Rule = (i, d) => {
  let cur: number;
  let prev: number;
  if (d.day) {
    const c = dayCur(i, d);
    if (c === null || i.prevHourly.length !== 24) return null;
    cur = c;
    prev = toNow(i.prevHourly, d.H, d.frac);
  } else {
    if (i.prevHourly.length !== 24) return null;
    cur = d.appTotal;
    prev = d.daySum(shiftDay(d.mon, -7), shiftDay(i.refDay, -8)) + toNow(i.prevHourly, d.H, d.frac);
  }
  if (prev < 1800 || cur < 600) return null;
  const p = pct(cur, prev);
  if (Math.abs(p) < 15) return null;
  const diff = Math.abs(cur - prev);
  let detail: string;
  if (d.day) {
    detail = i.isCurrent
      ? `比昨天同一时段${moreLess(p)}用了 ${dur(diff)}（${i.periodLabel} ${dur(cur)}，昨天此时 ${dur(prev)}）。`
      : `比前一天全天${moreLess(p)}用了 ${dur(diff)}（${i.periodLabel} ${dur(cur)}，前一天 ${dur(prev)}）。`;
  } else {
    detail = `比上周同期${moreLess(p)} ${dur(diff)}（${i.periodLabel} ${dur(cur)}，上周同期 ${dur(prev)}）。`;
  }
  return card({
    id: "app.vsPrev",
    tone: "neutral",
    icon: "trend",
    title: "同期对比",
    value: signedPct(p),
    trend: p > 0 ? "up" : "down",
    detail,
    score: 35 + Math.min(30, Math.abs(p) / 2),
    scope: "app",
    group: "total",
  });
};

const vsTypical: Rule = (i, d) => {
  let cur: number;
  let typ: number;
  let n = 0;
  if (d.day) {
    const c = dayCur(i, d);
    if (c === null || i.profile28.length !== 24) return null;
    cur = c;
    typ = toNow(i.profile28, d.H, d.frac);
  } else {
    if (i.refDay <= d.mon) return null;
    const last = shiftDay(i.refDay, -1);
    n = Math.round((parseYmd(i.refDay).getTime() - parseYmd(d.mon).getTime()) / 86400000);
    cur = d.daySum(d.mon, last);
    let t = 0;
    for (let k = 1; k <= 3; k++) t += d.daySum(shiftDay(d.mon, -7 * k), shiftDay(last, -7 * k));
    typ = t / 3;
  }
  if (typ < 1800) return null;
  const p = pct(cur, typ);
  if (Math.abs(p) < 25) return null;
  return card({
    id: "app.vsTypical",
    tone: "neutral",
    icon: "chart",
    title: "比平时",
    value: signedPct(p),
    trend: p > 0 ? "up" : "down",
    detail: d.day
      ? `比你平时这个时候${moreLess(p)}用了 ${dur(Math.abs(cur - typ))}（近 4 周平均到此时 ${dur(typ)}）。`
      : `${i.periodLabel}前 ${n} 天比近 3 周同期平均${moreLess(p)} ${Math.abs(p)}%（${dur(cur)} / ${dur(typ)}）。`,
    score: 30 + Math.min(30, Math.abs(p) / 2),
    scope: "app",
    group: "total",
  });
};

const longestFocus: Rule = (i, d) => {
  let best: FocusBlock | null = null;
  for (const b of i.focusBlocks) {
    if (!best) {
      best = b;
      continue;
    }
    const lb = b.endHour - b.startHour;
    const lc = best.endHour - best.startHour;
    if (lb > lc || (lb === lc && (b.seconds > best.seconds || (b.seconds === best.seconds && b.date > best.date)))) best = b;
  }
  if (!best) return null;
  const len = best.endHour - best.startHour;
  if (len < 2) return null;
  const top = best.topApp;
  const suffix = top ? `，主要在用 ${appName(top)}` : "";
  const when = span(best.startHour, best.endHour);
  return card({
    id: "app.longestFocus",
    tone: "positive",
    icon: "clock",
    title: "最长专注",
    value: `${len} 小时`,
    media: top ? { kind: "app", iconFile: top.iconFile } : undefined,
    route: top ? `/app/${top.id}` : undefined,
    detail: d.day
      ? `${when} 连续专注 ${len} 小时${suffix}。`
      : `${WEEK[dowOf(best.date)]} ${when} 连续专注 ${len} 小时${suffix}。`,
    score: 35 + Math.min(25, (len - 2) * 8 + 5),
    scope: "app",
    group: "focus",
  });
};

const noBreak: Rule = (i, d) => {
  // rows: [weekdayIndex, 24 seconds]
  const rows: { w: number; v: number[]; today: boolean }[] = [];
  const todayIdx = dowOf(i.refDay);
  if (d.day) {
    if (i.hourly.length !== 24) return null;
    rows.push({ w: todayIdx, v: i.hourly, today: i.isCurrent });
  } else {
    if (i.punch.length !== 168) return null;
    for (let w = 0; w <= todayIdx; w++) {
      const v = new Array(24).fill(0) as number[];
      for (const c of i.punch) if (c.weekday === w && c.hour >= 0 && c.hour < 24) v[c.hour] += c.seconds;
      rows.push({ w, v, today: i.isCurrent && w === todayIdx });
    }
  }
  let best = { run: 0, w: 0, s: 0, ongoing: false };
  for (const r of rows) {
    const sat = (h: number) => {
      if (r.today && h > d.H) return false;
      if (r.today && h === d.H) return d.elapsedSec >= 600 && r.v[h] >= 0.83 * d.elapsedSec;
      return r.v[h] >= 3000;
    };
    let run = 0;
    for (let h = 0; h < 24; h++) {
      run = sat(h) ? run + 1 : 0;
      if (run > 0 && run >= best.run) {
        const s = h - run + 1;
        const ongoing = r.today && h === d.H;
        best = { run, w: r.w, s, ongoing };
      }
    }
  }
  const { run, s, ongoing } = best;
  if (run < 3) return null;
  const e = s + run;
  return card({
    id: "app.noBreak",
    tone: "warning",
    icon: "pause",
    title: "该休息了",
    value: `${run} 小时`,
    detail: ongoing
      ? `已经连续 ${run} 小时几乎没停下，起来走走、喝口水吧。`
      : d.day
        ? `${span(s, e)} 每小时都用满 50 分钟以上，记得适时休息。`
        : `${WEEK[best.w]} ${span(s, e)} 连续 ${run} 小时几乎没有停下。`,
    score: 45 + Math.min(25, (run - 3) * 8) + (ongoing ? 10 : 0),
    scope: "app",
    group: "focus",
  });
};

const lateNight: Rule = (i, d) => {
  const lateDays28 = i.rhythm28.filter((r) => r.lateNightSeconds >= 900).length;
  if (d.day) {
    const x = i.rhythm28.find((r) => r.date === i.refDay)?.lateNightSeconds ?? 0;
    if (x < 900) return null;
    return card({
      id: "app.lateNight",
      tone: "warning",
      icon: "moon",
      title: "深夜使用",
      value: dur(x, true),
      detail: `${i.periodLabel}凌晨 0–5 点仍用了 ${dur(x)}${lateDays28 >= 3 ? `，近 4 周已有 ${lateDays28} 天熬夜` : ""}，注意休息。`,
      score: 50 + Math.min(30, (x / 600) * 5),
      scope: "app",
      group: "night",
    });
  }
  const days = i.rhythm28.filter((r) => r.date >= d.mon && r.date <= i.refDay && r.lateNightSeconds >= 900);
  const n = days.length;
  if (n < 2) return null;
  const sumLate = sum(days.map((r) => r.lateNightSeconds));
  return card({
    id: "app.lateNight",
    tone: "warning",
    icon: "moon",
    title: "深夜使用",
    value: `${n} 天`,
    detail: `${i.periodLabel}有 ${n} 天凌晨还在用电脑，共 ${dur(sumLate)}。`,
    score: 50 + Math.min(30, n * 6),
    scope: "app",
    group: "night",
  });
};

const firstStart: Rule = (i, d) => {
  const cut = d.day ? i.refDay : d.mon;
  const ok = (r: DayRhythm) => r.seconds >= 1800 && r.firstHour !== null && r.firstHour >= 5;
  const B = i.rhythm28.filter((r) => r.date < cut && ok(r));
  if (B.length < 5) return null;
  const base = median(B.map((r) => r.firstHour as number));
  let f: number;
  if (d.day) {
    const r = i.rhythm28.find((x) => x.date === i.refDay);
    if (!r || r.firstHour === null || r.firstHour < 5) return null;
    f = r.firstHour;
  } else {
    const days = i.rhythm28.filter((r) => r.date >= d.mon && r.date <= i.refDay && ok(r));
    if (days.length < 2) return null;
    f = Math.round((sum(days.map((r) => r.firstHour as number)) / days.length) * 2) / 2;
  }
  const diff = f - base;
  if (Math.abs(diff) < (d.day ? 2 : 1.5)) return null;
  const ew = diff < 0 ? "早" : "晚";
  return card({
    id: "app.firstStart",
    tone: "neutral",
    icon: "sun",
    title: "开工时间",
    value: hh(Math.round(f)),
    detail: d.day
      ? `${i.periodLabel} ${Math.round(f)} 点开始用电脑，比平时（${num(base)} 点）${ew} ${num(Math.abs(diff))} 小时。`
      : `${i.periodLabel}平均 ${num(f)} 点开工，比平时（${num(base)} 点）${ew} ${num(Math.abs(diff))} 小时。`,
    score: 25 + Math.min(20, Math.abs(diff) * 5),
    scope: "app",
    group: "rhythm",
  });
};

const lastEnd: Rule = (i, d) => {
  const valid = (r: DayRhythm) => r.lastHour !== null && r.lastHour >= 5;
  let refs: DayRhythm[];
  if (d.day) {
    const day = i.isCurrent ? shiftDay(i.refDay, -1) : i.refDay;
    refs = i.rhythm28.filter((r) => r.date === day && valid(r));
    if (refs.length < 1) return null;
  } else {
    const last = shiftDay(i.refDay, -1);
    refs = i.rhythm28.filter((r) => r.date >= d.mon && r.date <= last && valid(r));
    if (refs.length < 2) return null;
  }
  const first = refs.reduce((m, r) => (r.date < m ? r.date : m), refs[0].date);
  const B = i.rhythm28.filter((r) => r.date < first && r.seconds >= 1800 && valid(r));
  if (B.length < 5) return null;
  const base = median(B.map((r) => r.lastHour as number));
  const l = d.day
    ? (refs[0].lastHour as number)
    : Math.round((sum(refs.map((r) => r.lastHour as number)) / refs.length) * 2) / 2;
  const diff = l - base;
  if (Math.abs(diff) < (d.day ? 2 : 1.5)) return null;
  const end = Math.round(l) + 1;
  const lw = diff > 0 ? "晚" : "早";
  return card({
    id: "app.lastEnd",
    tone: end >= 23 ? "warning" : "neutral",
    icon: "clock",
    title: "收工时间",
    value: hh(end),
    detail: d.day
      ? `${i.isCurrent ? "昨天" : "当天"}最后活跃在 ${span(l, l + 1)}，比平时${lw} ${num(Math.abs(diff))} 小时收工。`
      : `${i.periodLabel}平均 ${end} 点收工，比平时${lw} ${num(Math.abs(diff))} 小时。`,
    score: 25 + Math.min(20, Math.abs(diff) * 5) + (l >= 23 ? 10 : 0),
    scope: "app",
    group: "rhythm",
  });
};

const weekendBalance: Rule = (i) => {
  let wdSum = 0;
  let wdN = 0;
  let weSum = 0;
  let weN = 0;
  for (const b of i.daily28) {
    const k = dayKey(b);
    if (k >= i.refDay) continue;
    if (dowOf(k) >= 5) {
      weSum += b.seconds;
      weN++;
    } else {
      wdSum += b.seconds;
      wdN++;
    }
  }
  if (weN < 4 || wdN === 0) return null;
  const wd = wdSum / wdN;
  const we = weSum / weN;
  if (wd + we < 3600 || wd <= 0) return null;
  const r = we / wd;
  if (Math.abs(r - 1) < 0.3) return null;
  const delta = Math.round((r - 1) * 100);
  return card({
    id: "app.weekendBalance",
    tone: "neutral",
    icon: "grid",
    title: "工作日/周末",
    value: signedPct(delta),
    detail: `近 4 周周末日均 ${dur(we)}，比工作日（${dur(wd)}）${moreLess(delta)} ${Math.abs(delta)}%。`,
    score: 20 + Math.min(20, Math.abs(r - 1) * 30) + (i.kind === "week" ? 10 : 0),
    scope: "app",
    group: "balance",
  });
};

const catName = (i: { categories: Category[] }, id: number) =>
  i.categories.find((c) => c.id === id)?.name ?? "未命名分类";

const categoryTop: Rule = (i) => {
  const tot = sum(i.categoryTotals.map((c) => c.seconds));
  const cands = i.categoryTotals.filter((c) => c.categoryId !== 0 && c.seconds > 0).sort((a, b) => b.seconds - a.seconds);
  const top = cands[0];
  if (!top || tot < 3600) return null;
  const s = share(top.seconds, tot);
  if (s < 0.4) return null;
  const second = cands[1];
  const tail = second ? `，其次是「${catName(i, second.categoryId)}」${p100(share(second.seconds, tot))}%` : "";
  return card({
    id: "app.categoryTop",
    tone: "neutral",
    icon: "layers",
    title: "主导分类",
    value: `${p100(s)}%`,
    route: `/categories/app/${top.categoryId}`,
    detail: `「${catName(i, top.categoryId)}」占了${i.periodLabel} ${p100(s)}% 的时间（${ds(top.seconds)}）${tail}。`,
    score: 25 + Math.min(20, (s - 0.4) * 50),
    scope: "app",
    group: "category",
  });
};

const uncategorized: Rule = (i) => {
  const tot = sum(i.categoryTotals.map((c) => c.seconds));
  const u = i.categoryTotals.find((c) => c.categoryId === 0)?.seconds ?? 0;
  const s = share(u, tot);
  if (u < 3600 || s < 0.3) return null;
  return card({
    id: "app.uncategorized",
    tone: "neutral",
    icon: "folder",
    title: "未分类",
    value: `${p100(s)}%`,
    route: "/categories",
    actionLabel: "去分类",
    detail: `${p100(s)}% 的时间（${dur(u)}）来自未分类应用，归类后统计会更准确。`,
    score: 20 + Math.min(20, s * 20),
    scope: "app",
    group: "category",
  });
};

const newApps: Rule = (i, d) => {
  const list = i.newApps.filter((a) => a.seconds >= 300 && !isSystem(a.app)).sort((a, b) => b.seconds - a.seconds);
  const n = list.length;
  if (n < 1) return null;
  const todayNew = list.filter((a) => a.firstSeen === i.refDay);
  const detail =
    d.day && todayNew.length
      ? `${i.periodLabel}首次使用 ${names(todayNew, 2)}${todayNew.length > 2 ? ` 等 ${todayNew.length} 个应用` : ""}。`
      : `本周新出现 ${n} 个应用：${names(list, 3)}${n > 3 ? " 等" : ""}。`;
  return card({
    id: "app.newApps",
    tone: "neutral",
    icon: "plus",
    title: "新应用",
    value: `${n} 个`,
    media: n === 1 ? { kind: "app", iconFile: list[0].app.iconFile } : undefined,
    route: n === 1 ? `/app/${list[0].app.id}` : "/apps",
    detail,
    score: 25 + Math.min(15, n * 3) + (d.day && todayNew.length ? 10 : 0),
    scope: "app",
    group: "apps",
  });
};

const streak: Rule = (i) => {
  if (!i.isCurrent) return null;
  const c = i.streaks.filter((s) => !isSystem(s.app) && s.currentStreak >= 3);
  if (!c.length) return null;
  const best = c.reduce((m, s) =>
    s.currentStreak > m.currentStreak || (s.currentStreak === m.currentStreak && s.app.totalTime > m.app.totalTime) ? s : m,
  );
  const n = best.currentStreak;
  const record = n === best.longestStreak && n >= 7;
  return card({
    id: "app.streak",
    tone: "positive",
    icon: "calendar",
    title: "连续使用",
    value: `${n} 天`,
    media: { kind: "app", iconFile: best.app.iconFile },
    route: `/app/${best.app.id}`,
    detail: `已连续 ${n} 天使用 ${appName(best.app)}${record ? "，刷新了个人纪录" : `，最长纪录 ${best.longestStreak} 天`}。`,
    score: 25 + Math.min(25, n * 1.5) + (record ? 10 : 0),
    scope: "app",
    group: "apps",
  });
};

const riser: Rule = (i, d) => {
  const c = i.compare.filter((x) => !isSystem(x.app));
  if (!c.length) return null;
  const r = c.reduce((m, x) => (x.current - x.previous > m.current - m.previous ? x : m));
  const diff = r.current - r.previous;
  if (diff < (d.day ? 1800 : 1200) || r.current < 1.5 * r.previous) return null;
  const pre = d.day ? "近 7 天，" : "";
  return card({
    id: "app.riser",
    tone: "neutral",
    icon: "trend",
    title: "增长最快",
    value: "+" + dur(diff, true),
    trend: "up",
    media: { kind: "app", iconFile: r.app.iconFile },
    route: `/app/${r.app.id}`,
    detail:
      r.previous > 0
        ? `${pre}${appName(r.app)} 比${i.compareLabel}多用 ${dur(diff, true)}（${ds(r.previous)} → ${ds(r.current)}）。`
        : `${pre}${appName(r.app)} 是${i.compareLabel}没有用过的新面孔，已用 ${dur(r.current)}。`,
    score: 25 + Math.min(25, (diff / 600) * 2),
    scope: "app",
    group: "change",
  });
};

const faller: Rule = (i, d) => {
  const c = i.compare.filter((x) => !isSystem(x.app));
  if (!c.length) return null;
  const f = c.reduce((m, x) => (x.current - x.previous < m.current - m.previous ? x : m));
  const drop = f.previous - f.current;
  if (drop < 1800 || f.current > 0.5 * f.previous) return null;
  return card({
    id: "app.faller",
    tone: "neutral",
    icon: "trend",
    title: "明显减少",
    value: "-" + dur(drop, true),
    trend: "down",
    media: { kind: "app", iconFile: f.app.iconFile },
    route: `/app/${f.app.id}`,
    detail: `${d.day ? "近 7 天，" : ""}${appName(f.app)} 比${i.compareLabel}少用了 ${dur(drop, true)}（${ds(f.previous)} → ${ds(f.current)}）。`,
    score: 22 + Math.min(20, (drop / 600) * 2),
    scope: "app",
    group: "change",
  });
};

const topShare: Rule = (i, d) => {
  const top = i.apps.find((u) => !isSystem(u.app));
  if (!top || d.appTotal < 3600) return null;
  const s = Math.min(1, share(top.seconds, d.appTotal));
  if (s < 0.35) return null;
  return card({
    id: "app.topShare",
    tone: "neutral",
    icon: "app",
    title: "最常用",
    value: `${p100(s)}%`,
    media: { kind: "app", iconFile: top.app.iconFile },
    route: `/app/${top.app.id}`,
    detail: `${appName(top.app)} 占了${i.periodLabel} ${p100(s)}% 的使用时间（${ds(top.seconds)}）。`,
    score: 20 + Math.min(20, (s - 0.35) * 60),
    scope: "app",
    group: "apps",
  });
};

// ------------------------------------------------------------------ web rules

const coverage: Rule = (i) => {
  const cv = i.coverage;
  if (!cv) return null;
  const b = cv.browserSeconds;
  const w = cv.webSeconds;
  if (b < 1800) return null;
  const r = Math.min(1, share(w, b));
  const base = { id: "web.coverage" as const, icon: "globe" as const, title: "网页覆盖", scope: "web" as const, group: "coverage" };
  if (!i.webEnabled) {
    return card({
      ...base,
      tone: "warning",
      score: 50,
      route: "/settings",
      actionLabel: "去开启",
      value: dur(b, true),
      detail: `网站统计已关闭，浏览器中的 ${dur(b)} 没有细分到网站。`,
    });
  }
  if (r < 0.3) {
    return card({
      ...base,
      tone: "warning",
      score: 55,
      route: "/settings",
      actionLabel: "查看设置",
      value: `${p100(r)}%`,
      detail: `浏览器用了 ${dur(b)}，扩展只记录到 ${dur(w)}，请检查浏览器扩展是否已安装并连接。`,
    });
  }
  if (r < 0.7) {
    const top = cv.browsers.length ? cv.browsers.reduce((m, x) => (x.seconds > m.seconds ? x : m)) : null;
    const mid = top ? `${top.name} 用了 ${dur(top.seconds)}，` : "";
    return card({
      ...base,
      tone: "neutral",
      score: 30,
      value: `${p100(r)}%`,
      detail: `扩展记录了 ${p100(r)}% 的浏览器时间，${mid}部分浏览器可能未装扩展。`,
    });
  }
  return card({
    ...base,
    tone: "positive",
    score: 15,
    value: `${p100(r)}%`,
    detail: `网页数据覆盖了 ${p100(r)}% 的浏览器时间，网站统计可信。`,
  });
};

const deepRead: Rule = (i) => {
  if (i.histogram.length < 7) return null;
  const deep = i.histogram.filter((b) => b.minSec >= 600);
  const n = sum(deep.map((b) => b.count));
  const secs = sum(deep.map((b) => b.seconds));
  if (n < 1) return null;
  let best: TopPage | null = null;
  let bestAvg = 0;
  for (const p of i.topPages) {
    if (p.visits <= 0) continue;
    const avg = p.seconds / p.visits;
    if (avg >= 600 && avg > bestAvg) {
      best = p;
      bestAvg = avg;
    }
  }
  return card({
    id: "web.deepRead",
    tone: "positive",
    icon: "eye",
    title: "深度阅读",
    value: `${n} 次`,
    media: best ? { kind: "site", iconFile: best.siteIcon } : undefined,
    route: best ? `/site/${best.siteId}` : undefined,
    detail: best
      ? `有 ${n} 次停留超过 10 分钟，最投入的是「${clip(best.title || best.domain)}」（平均 ${dur(bestAvg)}/次）。`
      : `有 ${n} 次页面停留超过 10 分钟，共 ${dur(secs)}。`,
    score: 25 + Math.min(25, n * 4),
    scope: "web",
    group: "webDepth",
  });
};

const skimming: Rule = (i) => {
  if (i.histogram.length < 7) return null;
  const total = sum(i.histogram.map((b) => b.count));
  const skim = sum(i.histogram.filter((b) => b.maxSec !== null && b.maxSec <= 30).map((b) => b.count));
  if (total < 30) return null;
  const r = skim / total;
  const base = { id: "web.skimming" as const, icon: "list" as const, title: "快速浏览", route: "/web", scope: "web" as const, group: "webDepth", value: `${p100(r)}%` };
  if (r >= 0.6) {
    return card({
      ...base,
      tone: "warning",
      score: 35 + Math.min(20, (r - 0.6) * 50),
      detail: `${p100(r)}% 的页面停留不到 30 秒（${skim}/${total} 次），浏览比较碎片化。`,
    });
  }
  if (r <= 0.25) {
    return card({ ...base, tone: "positive", score: 20, detail: `只有 ${p100(r)}% 的访问短于 30 秒，浏览很专注。` });
  }
  return null;
};

const countVsTime: Rule = (i) => {
  const B = i.sites[0];
  if (!B || !i.topPages.length) return null;
  const agg = new Map<number, { siteId: number; domain: string; siteIcon: string; visits: number; seconds: number }>();
  for (const p of i.topPages) {
    const a = agg.get(p.siteId) ?? { siteId: p.siteId, domain: p.domain, siteIcon: p.siteIcon, visits: 0, seconds: 0 };
    a.visits += p.visits;
    a.seconds += p.seconds;
    agg.set(p.siteId, a);
  }
  let A: { siteId: number; domain: string; siteIcon: string; visits: number; seconds: number } | null = null;
  for (const a of agg.values()) if (!A || a.visits > A.visits) A = a;
  if (!A || A.siteId === B.site.id || A.visits < 10 || A.seconds >= 0.5 * B.seconds) return null;
  const sA = i.sites.find((s) => s.site.id === A!.siteId)?.site;
  const nameA = sA ? siteLabel(sA) : A.domain;
  return card({
    id: "web.countVsTime",
    tone: "neutral",
    icon: "link",
    title: "次数≠时长",
    value: `${A.visits} 次`,
    media: { kind: "site", iconFile: A.siteIcon },
    route: `/site/${A.siteId}`,
    detail: `打开最频繁的是 ${nameA}（${A.visits} 次，平均 ${dur(A.seconds / A.visits)}），停留最久的却是 ${siteLabel(B.site)}（${dur(B.seconds)}）。`,
    score: 30,
    scope: "web",
    group: "webSites",
  });
};

const webShare: Rule = (i, d) => {
  const ws = i.webSummary;
  if (!ws) return null;
  const w = ws.totalSeconds;
  if (d.appTotal < 3600 || w < 600) return null;
  const s = Math.min(1, share(w, d.appTotal));
  return card({
    id: "web.share",
    tone: "neutral",
    icon: "monitor",
    title: "网页占比",
    value: `${p100(s)}%`,
    route: "/web",
    detail: `网页浏览占屏幕时间的 ${p100(s)}%（${dur(w)}），访问了 ${ws.sites} 个网站、${ws.pages} 个页面。`,
    score: 15 + Math.min(20, s * 20),
    scope: "web",
    group: "webTotal",
  });
};

const siteRiser: Rule = (i) => {
  let best: { site: WebSite; seconds: number; prev: number; diff: number } | null = null;
  for (const s of i.sites) {
    const prev = i.prevSites.find((p) => p.site.id === s.site.id)?.seconds ?? 0;
    const diff = s.seconds - prev;
    if (!best || diff > best.diff) best = { site: s.site, seconds: s.seconds, prev, diff };
  }
  if (!best || best.diff < 1200 || best.seconds < 1.5 * best.prev) return null;
  const { site, seconds, prev, diff } = best;
  return card({
    id: "web.siteRiser",
    tone: "neutral",
    icon: "trend",
    title: "网站升温",
    value: "+" + dur(diff, true),
    trend: "up",
    media: { kind: "site", iconFile: site.iconFile },
    route: `/site/${site.id}`,
    detail:
      prev > 0
        ? `${siteLabel(site)} 比${i.prevLabel}多了 ${dur(diff, true)}（${ds(prev)} → ${ds(seconds)}）。`
        : `${siteLabel(site)} 是${i.prevLabel}没有访问过的网站，已停留 ${dur(seconds)}。`,
    score: 25 + Math.min(20, (diff / 600) * 2),
    scope: "web",
    group: "webSites",
  });
};

const webPeakHour: Rule = (i, d) => {
  if (i.webHours.length !== 24) return null;
  const tot = sum(i.webHours.map((h) => h.seconds));
  if (tot < 1800) return null;
  let h = 0;
  i.webHours.forEach((x, k) => {
    if (x.seconds > i.webHours[h].seconds) h = k;
  });
  const cell = i.webHours[h];
  const apart = d.appPeakHour >= 0 && Math.abs(h - d.appPeakHour) >= 3 ? `，与电脑使用高峰（${hh(d.appPeakHour)}）错开` : "";
  return card({
    id: "web.peakHour",
    tone: "neutral",
    icon: "chart",
    title: "浏览高峰",
    value: hh(h),
    detail: `网页浏览集中在 ${span(h, h + 1)}，${cell.visits} 次访问、${dur(cell.seconds)}${apart}。`,
    score: 15 + Math.min(15, share(cell.seconds, tot) * 30),
    scope: "web",
    group: "webTotal",
  });
};

const APP_RULES: Rule[] = [
  peakHour,
  vsPrev,
  vsTypical,
  longestFocus,
  noBreak,
  lateNight,
  firstStart,
  lastEnd,
  weekendBalance,
  categoryTop,
  uncategorized,
  newApps,
  streak,
  riser,
  faller,
  topShare,
];
const WEB_RULES: Rule[] = [coverage, deepRead, skimming, countVsTime, webShare, siteRiser, webPeakHour];

function safe<I, D>(r: (i: I, d: D) => InsightCard | null, i: I, d: D): InsightCard | null {
  try {
    return r(i, d);
  } catch (e) {
    console.warn("[insight] rule failed", e);
    return null;
  }
}

/** All candidate cards (nulls dropped), sorted by score desc (ties: rule order). */
export function buildInsights(input: InsightInput): InsightCard[] {
  let d: Derived;
  try {
    d = derive(input);
  } catch {
    return [];
  }
  const rules = [...APP_RULES, ...(input.webEnabled ? WEB_RULES : [coverage])];
  return rules
    .map((r, k) => ({ c: safe(r, input, d), k }))
    .filter((x): x is { c: InsightCard; k: number } => !!x.c)
    .sort((a, b) => b.c.score - a.c.score || a.k - b.k)
    .map((x) => x.c);
}

const APPS_IDS: InsightId[] = [
  "app.newApps",
  "app.streak",
  "app.riser",
  "app.faller",
  "app.topShare",
  "app.categoryTop",
  "app.uncategorized",
  "app.longestFocus",
];

/** Picks the cards for one placement from buildInsights() output. */
export function selectInsights(cards: InsightCard[], placement: InsightPlacement): InsightCard[] {
  const order = new Map(cards.map((c, k) => [c, k]));
  const byScore = (a: InsightCard, b: InsightCard) => b.score - a.score || order.get(a)! - order.get(b)!;
  if (placement === "overview") {
    const picked: InsightCard[] = [];
    const groups = new Set<string>();
    let warnings = 0;
    let web = 0;
    const ok = (c: InsightCard) =>
      !groups.has(c.group) && (c.tone !== "warning" || warnings < 2) && (c.scope !== "web" || web < 3);
    const add = (c: InsightCard) => {
      picked.push(c);
      groups.add(c.group);
      if (c.tone === "warning") warnings++;
      if (c.scope === "web") web++;
    };
    const bestWeb = cards.find((c) => c.scope === "web" && c.score >= 25);
    if (bestWeb) add(bestWeb);
    for (const c of cards) {
      if (picked.length >= 6) break;
      if (c === bestWeb) continue;
      if (ok(c)) add(c);
    }
    return picked.sort(byScore);
  }
  // web page: the "tracking is off" coverage card duplicates the page's own WebDisabled notice
  const offNotice = (c: InsightCard) => c.id === "web.coverage" && c.route === "/settings" && c.actionLabel === "去开启";
  const allowed = (c: InsightCard) =>
    placement === "apps" ? APPS_IDS.includes(c.id) : c.id.startsWith("web.") && !offNotice(c);
  const limit = (g: string) => (placement === "apps" && g === "apps" ? 2 : 1);
  const used = new Map<string, number>();
  const out: InsightCard[] = [];
  for (const c of cards) {
    if (out.length >= 3) break;
    if (!allowed(c)) continue;
    const n = used.get(c.group) ?? 0;
    if (n >= limit(c.group)) continue;
    used.set(c.group, n + 1);
    out.push(c);
  }
  return out;
}

// ------------------------------------------------------------------ per-app rules (AppDetail)

type AppRule = (i: AppInsightInput, app: App) => InsightCard | null;

const dStreak: AppRule = (i) => {
  const s = i.streak;
  if (!s) return null;
  if (s.currentStreak >= 2) {
    return card({
      id: "detail.streak",
      tone: "positive",
      icon: "calendar",
      title: "连续使用",
      value: `${s.currentStreak} 天`,
      detail: `已连续 ${s.currentStreak} 天使用，最长纪录 ${s.longestStreak} 天，累计 ${s.activeDays} 天。`,
      score: 40 + Math.min(20, s.currentStreak),
      scope: "app",
      group: "d-streak",
    });
  }
  if (s.firstSeen) {
    return card({
      id: "detail.streak",
      tone: "neutral",
      icon: "calendar",
      title: "累计使用",
      value: `${s.activeDays} 天`,
      detail: `共有 ${s.activeDays} 天用过它，首次 ${mdText(s.firstSeen)}，最近 ${s.lastSeen ? mdText(s.lastSeen) : "—"}。`,
      score: 20,
      scope: "app",
      group: "d-streak",
    });
  }
  return null;
};

const dTypicalHours: AppRule = (i) => {
  const p = i.profile;
  if (p.length !== 24) return null;
  const tot = sum(p);
  if (tot < 60) return null;
  let s = 0;
  let win = -1;
  for (let k = 0; k <= 21; k++) {
    const w = p[k] + p[k + 1] + p[k + 2];
    if (w > win) {
      win = w;
      s = k;
    }
  }
  let peak = 0;
  p.forEach((v, k) => {
    if (v > p[peak]) peak = k;
  });
  return card({
    id: "detail.typicalHours",
    tone: "neutral",
    icon: "clock",
    title: "常用时段",
    value: `${s}–${s + 3} 点`,
    detail: `通常在 ${span(s, s + 3)} 使用，占 ${p100(win / tot)}%；高峰在 ${peak} 点，日均 ${dur(tot)}。`,
    score: 35,
    scope: "app",
    group: "d-hours",
  });
};

const dCategoryShare: AppRule = (i, app) => {
  const cat = app.categoryId;
  if (cat === 0) {
    return card({
      id: "detail.categoryShare",
      tone: "neutral",
      icon: "layers",
      title: "分类占比",
      route: "/categories",
      actionLabel: "去分类",
      detail: "还没有归入任何分类，分类后可在分类视图中统计。",
      score: 25,
      scope: "app",
      group: "d-cat",
    });
  }
  const links = i.categoryApps.filter((l) => l.categoryId === cat).sort((a, b) => b.seconds - a.seconds);
  const idx = links.findIndex((l) => l.app.id === app.id);
  const mine = idx >= 0 ? links[idx] : null;
  const catTot = i.categoryTotals.find((c) => c.categoryId === cat)?.seconds ?? 0;
  if (!mine || catTot <= 0) return null;
  const sh = p100(Math.min(1, mine.seconds / catTot));
  return card({
    id: "detail.categoryShare",
    tone: "neutral",
    icon: "layers",
    title: "分类占比",
    value: `${sh}%`,
    route: `/categories/app/${cat}`,
    detail: `近 28 天占「${catName(i, cat)}」的 ${sh}%，同类 ${links.length} 个应用中排第\u00a0${idx + 1}。`,
    score: 30,
    scope: "app",
    group: "d-cat",
  });
};

const dTrend: AppRule = (i) => {
  const v = i.daily14.map((b) => b.seconds);
  if (v.length < 14) return null;
  const prev = sum(v.slice(0, 7));
  const cur = sum(v.slice(7, 14));
  if (Math.max(cur, prev) < 600) return null;
  if (prev === 0) {
    return card({
      id: "detail.trend",
      tone: "neutral",
      icon: "trend",
      title: "近期趋势",
      value: dur(cur, true),
      detail: `近 7 天开始使用，共 ${dur(cur)}。`,
      score: 25,
      scope: "app",
      group: "d-trend",
    });
  }
  const p = pct(cur, prev);
  if (Math.abs(p) < 20) return null;
  return card({
    id: "detail.trend",
    tone: "neutral",
    icon: "trend",
    title: "近期趋势",
    value: signedPct(p),
    trend: p > 0 ? "up" : "down",
    detail: `近 7 天 ${dur(cur)}，比之前 7 天${moreLess(p)} ${Math.abs(p)}%。`,
    score: 25 + Math.min(15, Math.abs(p) / 4),
    scope: "app",
    group: "d-trend",
  });
};

const DETAIL_RULES: AppRule[] = [dStreak, dTypicalHours, dCategoryShare, dTrend];

/** Per-app cards for AppDetail, sorted, max 3. */
export function buildAppInsights(input: AppInsightInput): InsightCard[] {
  const app = input.app;
  if (!app) return [];
  return DETAIL_RULES.map((r, k) => ({ c: safe(r, input, app), k }))
    .filter((x): x is { c: InsightCard; k: number } => !!x.c)
    .sort((a, b) => b.c.score - a.c.score || a.k - b.k)
    .slice(0, 3)
    .map((x) => x.c);
}

/** Empty input factory (used as allSettled defaults and for first render). */
export function emptyInsightInput(kind: RangeKind): InsightInput {
  const now = new Date();
  const t = ymd(now);
  const y = shiftDay(t, -1);
  const mon = ymd(weekStart(parseYmd(t)));
  const range = kind === "day" ? { start: t, end: t } : { start: mon, end: shiftDay(mon, 6) };
  const prevRange = kind === "day" ? { start: y, end: y } : { start: shiftDay(mon, -7), end: shiftDay(mon, -1) };
  return {
    kind,
    isCurrent: true,
    now,
    refDay: t,
    range,
    prevRange,
    prevSameEnd: kind === "day" ? y : shiftDay(t, -7),
    compareLabel: kind === "day" ? "前 7 天" : "上周同期",
    prevLabel: kind === "day" ? "昨天" : "上周同期",
    periodLabel: kind === "day" ? "今天" : "本周",
    hourly: [],
    prevHourly: [],
    punch: [],
    daily28: [],
    rhythm28: [],
    profile28: [],
    focusBlocks: [],
    compare: [],
    apps: [],
    categoryTotals: [],
    categories: [],
    newApps: [],
    streaks: [],
    webEnabled: true,
    webSummary: null,
    sites: [],
    prevSites: [],
    coverage: null,
    histogram: [],
    topPages: [],
    webHours: [],
  };
}

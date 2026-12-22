// Plain-language word helpers (design/13-header-insights.md §9.5.2, §9.4.4). Shared by the overview cards so the
// category card and the insight card say "more / less than usual" the same way. Never %, ±, or jargon.
import { durShort } from "./fmt";

const M = 60;
const H = 3600;

/** Total as a value (§9.5.2 tot, one unit style for every card): ≥ 100h → "{h} 小时", else `durShort` ("3h 6m" / "40m"). */
export function tot(s: number): string {
  if (s >= 100 * H) return `${Math.round(s / H)} 小时`;
  if (s >= M) return durShort(s);
  return s > 0 ? "<1m" : "0m";
}

export type Amt = { k: "same" | "min" | "almostHour" | "h" | "hPlus" | "hHalf" | "almostH"; n: number };
/** Size of a difference in plain steps (§9.5.2 amt); < 3m → same. Whole minutes first, as the totals are shown
 *  (9h 39m − 8h 52m = 47m → 45 minutes). The one copy every card uses. */
export function amtOf(s: number): Amt {
  const x = Math.floor(Math.abs(s) / M);
  if (x < 3) return { k: "same", n: 0 };
  if (x < 50) return { k: "min", n: Math.max(5, Math.round(x / 5) * 5) };
  if (x < 60) return { k: "almostHour", n: 1 };
  const h = Math.floor(x / 60);
  const r = x % 60;
  if (r < 5) return { k: "h", n: h };
  if (r < 20) return { k: "hPlus", n: h };
  if (r < 40) return { k: "hHalf", n: h };
  return { k: "almostH", n: h + 1 };
}
/** "20 分钟" / "快一小时" / "1 个多小时" / "1.5 小时" / "快 4 小时" / "差不多". */
export function amt(s: number): string {
  const { k, n } = amtOf(s);
  switch (k) {
    case "same": return "差不多";
    case "min": return `${n} 分钟`;
    case "almostHour": return "快一小时";
    case "h": return `${n} 小时`;
    case "hPlus": return `${n} 个多小时`;
    case "hHalf": return `${n}.5 小时`;
    case "almostH": return `快 ${n} 小时`;
  }
}
/** The amount starts with a word (快一小时), not with a number: 多了快一小时, but 多 20 分钟. */
export const wordFirst = (a: Amt) => a.k === "almostHour" || a.k === "almostH";

export type Frac = { k: "halfPlus" | "quarter" | "third" | "half" | "twoThirds" | "threeQuarters" | "pct"; p: number };
/** Share in steps (§9.5.2 frac): 51–58 → just over half; ±4 of a simple fraction → that one; else percent. `p` in percent. */
export function fracOf(p: number): Frac {
  const q = Math.round(p);
  if (q >= 51 && q <= 58) return { k: "halfPlus", p: q };
  const near: [number, Frac["k"]][] = [[25, "quarter"], [33, "third"], [50, "half"], [67, "twoThirds"], [75, "threeQuarters"]];
  return { k: near.find(([v]) => Math.abs(q - v) <= 4)?.[1] ?? "pct", p: q };
}
/** 一半多 / 四分之一 / … / "62%". */
export function frac(p: number): string {
  const f = fracOf(p);
  switch (f.k) {
    case "halfPlus": return "一半多";
    case "quarter": return "四分之一";
    case "third": return "三分之一";
    case "half": return "一半";
    case "twoThirds": return "三分之二";
    case "threeQuarters": return "四分之三";
    case "pct": return `${f.p}%`;
  }
}

/** What a value is compared with. `wd`: 0 = Sunday. */
export type Ref =
  | { id: "usual" | "usualNow" | "weeks" | "weeksNow" | "before" | "spans" }
  | { id: "prevDays"; n: number }
  | { id: "usualWeekday"; wd: number };

export type VsKind =
  | "rare" // usual < 3m, x ≥ 10m
  | "unused" // x < 1m, usual ≥ 5m
  | "times"
  | "nearDouble"
  | "more"
  | "same"
  | "less"
  | "halfPlus"
  | "underHalf"
  | "third"
  | "fourth"
  | "scrap"
  | "none";

/** Classify x against usual u (§9.4.4 table; "差不多" = |r − 1| < 0.15 or a difference < 3m). */
export function vsKind(x: number, u: number): { kind: VsKind; r: number } {
  const r = u > 0 ? x / u : Infinity;
  if (x < M && u >= 5 * M) return { kind: "unused", r };
  if (u < 3 * M) return { kind: x >= 10 * M ? "rare" : "same", r };
  if (Math.abs(x - u) < 3 * M || Math.abs(r - 1) < 0.15) return { kind: "same", r };
  if (r >= 1.9) return { kind: "times", r };
  if (r >= 1.7) return { kind: "nearDouble", r };
  if (r > 1) return { kind: "more", r };
  if (r >= 0.65) return { kind: "less", r };
  if (r >= 0.5) return { kind: "halfPlus", r };
  if (r >= 0.4) return { kind: "underHalf", r };
  if (r >= 0.25) return { kind: "third", r };
  if (r >= 0.2) return { kind: "fourth", r };
  if (r >= 0.1) return { kind: "scrap", r };
  return { kind: "none", r };
}

const times = (r: number) => {
  const n = Math.round(r * 2) / 2;
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
};
/** "多 20 分钟" but "多了快一小时". */
const moreLess = (word: "多" | "少", d: number) => (wordFirst(amtOf(d)) ? `${word}了${amt(d)}` : `${word} ${amt(d)}`);

/** Short row word, the reference left out (the card header says it once): 是 2 倍 / 少 50 分钟 / 差不多 / 没用过 … */
export function vsShort(x: number, u: number): string {
  const { kind, r } = vsKind(x, u);
  switch (kind) {
    case "rare": return "平时几乎不用";
    case "unused": return "没用过";
    case "times": return `平时的 ${times(r)} 倍`;
    case "nearDouble": return "多了快一倍";
    case "more": return moreLess("多", x - u);
    case "same": return "差不多";
    case "less": return moreLess("少", u - x);
    case "halfPlus": return "只有一半多";
    case "underHalf": return "不到一半";
    case "third": return "大约三分之一";
    case "fourth": return "四分之一左右";
    case "scrap": return "不到五分之一";
    case "none": return "几乎没开";
  }
}

/** Full sentence with the reference (§9.5.2 vs): 是平时的 2 倍 / 比平时少 50 分钟 / 和平时差不多 … */
export function vsLong(x: number, u: number, ref: string): string {
  const { kind, r } = vsKind(x, u);
  switch (kind) {
    case "rare": return `${ref}几乎不用`;
    case "unused": return "这次没用过";
    case "times": return `是${ref}的 ${times(r)} 倍`;
    case "nearDouble": return `比${ref}多了快一倍`;
    case "more": return `比${ref}${moreLess("多", x - u)}`;
    case "same": return `和${ref}差不多`;
    case "less": return `比${ref}${moreLess("少", u - x)}`;
    case "halfPlus": return `只有${ref}的一半多`;
    case "underHalf": return `不到${ref}的一半`;
    case "third": return `大约${ref}的三分之一`;
    case "fourth": return `只有${ref}的四分之一左右`;
    case "scrap": return `不到${ref}的五分之一`;
    case "none": return "几乎没开";
  }
}

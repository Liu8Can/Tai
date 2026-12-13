// Small pure helpers local to the Web page (duplicated per page dir by design — no new shared lib files).
export const pad2 = (n: number) => String(n).padStart(2, "0");
/**
 * Name for a favicon's letter fallback = the registrable label: "www.bilibili.com" → "bilibili",
 * "doc.rust-lang.org" → "rust-lang", "news.ycombinator.com" → "ycombinator", "bbc.co.uk" → "bbc".
 * (Stripping only www/m/en left "doc." / "news." / "mail." sites with a meaningless first letter.)
 */
export function avatarName(domain: string): string {
  const host = domain.replace(/:\d+$/, "").toLowerCase();
  if (/^[\d.]+$/.test(host) || !host.includes(".")) return host || domain;
  const parts = host.split(".").filter(Boolean);
  let i = parts.length - 2;
  // two-part public suffixes such as co.uk / com.cn / ac.jp
  if (i > 0 && parts[i].length <= 3 && /^(co|com|net|org|gov|edu|ac|or|ne|go)$/.test(parts[i])) i--;
  return parts[Math.max(0, i)] || domain;
}
export const hourSpan = (h: number) => `${pad2(h)}:00 – ${pad2(h + 1)}:00`;

/** Short "M月D日 HH:mm" from "yyyy-MM-dd HH:mm:ss". */
export function shortTime(t: string): string {
  if (!t || t.length < 16) return t ?? "";
  return `${Number(t.slice(5, 7))}月${Number(t.slice(8, 10))}日 ${t.slice(11, 16)}`;
}


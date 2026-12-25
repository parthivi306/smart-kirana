import type { Unit } from "./types";

export const rs = (rupees: number) => Math.round(rupees * 100);
export function fmt(paise: number): string {
  const neg = paise < 0, p = Math.abs(paise);
  const whole = Math.floor(p / 100).toLocaleString("en-IN");
  const rest = p % 100;
  return `${neg ? "-" : ""}₹${whole}${rest ? "." + String(rest).padStart(2, "0") : ""}`;
}
export const basis = (u: Unit) => (u === "pc" ? 1 : 1000);
export const amountFor = (price: number, qty: number, u: Unit) => Math.round((price * qty) / basis(u));
/** "50 rupaye ki cheeni" -> grams. Pieces only when it divides exactly, otherwise we must ask. */
export function qtyFor(amount: number, price: number, u: Unit): number | null {
  if (price <= 0) return null;
  if (u === "pc") return amount % price === 0 ? amount / price : null;
  return Math.round((amount * 1000) / price);
}
export function toBase(qty: number, unit: string | null, target: Unit): number | null {
  const table: Record<string, [Unit, number]> = {
    kg: ["g", 1000], g: ["g", 1], l: ["ml", 1000], ml: ["ml", 1], pc: ["pc", 1], dozen: ["pc", 12],
  };
  if (unit === null) return target === "pc" ? Math.round(qty) : null;
  const [base, factor] = table[unit];
  // Shops say "ek kilo tel" for loose oil; without a density we do not convert, we ask.
  return base === target ? Math.round(qty * factor) : null;
}
export function fmtQty(q: number, u: Unit, lang: "hi" | "en" = "en"): string {
  const w = lang === "hi" ? { kg: "किलो", g: "ग्राम", l: "लीटर", ml: "मिली", pc: "पीस" } : { kg: "kg", g: "g", l: "L", ml: "ml", pc: "pc" };
  const n = (x: number) => String(Math.round(x * 100) / 100);
  if (u === "pc") return `${n(q)} ${w.pc}`;
  const big = u === "g" ? w.kg : w.l, small = u === "g" ? w.g : w.ml;
  return Math.abs(q) >= 1000 ? `${n(q / 1000)} ${big}` : `${n(q)} ${small}`;
}
export function dayKey(ts: number): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
export function addDays(key: string, n: number): string {
  const [y, m, d] = key.split("-").map(Number);
  return dayKey(new Date(y, m - 1, d + n, 12).getTime());
}
export function daysBetween(a: string, b: string): number {
  const f = (k: string) => { const [y, m, d] = k.split("-").map(Number); return Date.UTC(y, m - 1, d); };
  return Math.round((f(b) - f(a)) / 86400000);
}

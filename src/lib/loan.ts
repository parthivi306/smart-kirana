/**
 * Loan readiness, worked out by code from the khata. DEMO: no lender is connected and nothing is sent.
 * The score is our own simple rule, not a credit score, and the offers below are made-up samples.
 */
import { active, balanceOf, summarise, type Books } from "./engine";
import { addDays, dayKey, fmt } from "./money";

export const MIN_DAYS = 14, MIN_SALE_DAYS = 10;
const WINDOW = 90, CAP = 2_00_000_00, FLOOR = 5_000_00, STEP = 1_000_00;

export interface Profile {
  from: string; to: string; days: number; saleDays: number;
  monthlySales: number; monthlyExpenses: number; digitalPct: number;
  /** share of udhaar given in this period that has come back; null = no udhaar given */
  recoveryPct: number | null; udhaarNow: number;
}
export function profile(b: Books, now: number): Profile {
  const to = dayKey(now), start = addDays(to, -(WINDOW - 1));
  const sales = active(b.txns).filter((t) => t.type === "sale" && dayKey(t.at) >= start && dayKey(t.at) <= to);
  const first = sales.reduce((d, t) => (dayKey(t.at) < d ? dayKey(t.at) : d), to);
  const days = sales.length ? Math.round((Date.parse(to) - Date.parse(first)) / 86_400_000) + 1 : 0;
  const s = summarise(b, first, to), per30 = (n: number) => (days ? Math.round((n * 30) / days) : 0);
  return {
    from: first, to, days, saleDays: new Set(sales.map((t) => dayKey(t.at))).size,
    monthlySales: per30(s.sales), monthlyExpenses: per30(s.expenses),
    digitalPct: s.sales ? Math.round((s.upi * 100) / s.sales) : 0,
    recoveryPct: s.udhaar ? Math.min(100, Math.round((s.collected * 100) / s.udhaar)) : null,
    udhaarNow: b.customers.reduce((n, c) => n + Math.max(0, balanceOf(c.id, b.txns)), 0),
  };
}

export interface Score { eligible: boolean; points: { key: "history" | "regular" | "digital" | "recovery"; got: number; max: number }[]; total: number; limit: number }
export function score(p: Profile): Score {
  const points: Score["points"] = [
    { key: "history", max: 30, got: Math.round((Math.min(p.days, WINDOW) / WINDOW) * 30) },
    { key: "regular", max: 20, got: p.days ? Math.round((p.saleDays / p.days) * 20) : 0 },
    { key: "digital", max: 20, got: Math.min(20, Math.round(p.digitalPct * 0.4)) },
    { key: "recovery", max: 30, got: p.recoveryPct === null ? 20 : Math.round(p.recoveryPct * 0.3) },
  ];
  const total = points.reduce((n, x) => n + x.got, 0);
  // Half a month of sales at a full score, less for a lower one.
  const raw = Math.min(CAP, Math.floor((p.monthlySales * total) / 200 / STEP) * STEP);
  const eligible = p.days >= MIN_DAYS && p.saleDays >= MIN_SALE_DAYS && raw >= FLOOR;
  return { eligible, points, total, limit: eligible ? raw : 0 };
}

export const LENDERS = [
  { name: "Demo Lender A", rate: 18, feePct: 2, months: 6 },
  { name: "Demo Lender B", rate: 22, feePct: 1, months: 12 },
  { name: "Demo Lender C", rate: 24, feePct: 0, months: 3 },
] as const;
/** Monthly instalment on a reducing balance, rounded up to the paisa. */
export function emi(principal: number, ratePct: number, months: number): number {
  const r = ratePct / 1200;
  return Math.ceil(r === 0 ? principal / months : (principal * r) / (1 - (1 + r) ** -months));
}
/** Yearly cost with the fee included: the rate at which the instalments are worth what he actually receives. */
export function apr(principal: number, fee: number, instalment: number, months: number): number {
  let lo = 0, hi = 2;
  for (let i = 0; i < 60; i++) {
    const r = (lo + hi) / 2, worth = r === 0 ? instalment * months : (instalment * (1 - (1 + r) ** -months)) / r;
    if (worth > principal - fee) lo = r; else hi = r;
  }
  return Math.round(lo * 12 * 1000) / 10;
}
export interface Offer { lender: string; amount: number; months: number; rate: number; fee: number; emi: number; total: number; apr: number }
/** Every sample offer, cheapest yearly cost first. No lender is pushed ahead. */
export function offers(limit: number): Offer[] {
  if (limit <= 0) return [];
  return LENDERS.map((l) => {
    const fee = Math.round((limit * l.feePct) / 100), i = emi(limit, l.rate, l.months);
    return { lender: l.name, amount: limit, months: l.months, rate: l.rate, fee, emi: i, total: i * l.months + fee, apr: apr(limit, fee, i, l.months) };
  }).sort((a, b) => a.apr - b.apr);
}

export const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
/** A page he can print and show to any lender or bank. */
export function statement(b: Books, shop: string, now: number): string {
  const p = profile(b, now), months: [string, string][] = [];
  for (let i = 2; i >= 0; i--) {
    const d = new Date(now); d.setDate(1); d.setMonth(d.getMonth() - i);
    const start = dayKey(d.getTime()), end = dayKey(new Date(d.getFullYear(), d.getMonth() + 1, 0, 12).getTime());
    months.push([start, end]);
  }
  const rows = months.map(([a, z]) => { const s = summarise(b, a, z); return `<tr><td>${a.slice(0, 7)}</td><td>${fmt(s.sales)}</td><td>${fmt(s.cash)}</td><td>${fmt(s.upi)}</td><td>${fmt(s.udhaar)}</td><td>${fmt(s.collected)}</td><td>${fmt(s.expenses)}</td></tr>`; }).join("");
  return `<!doctype html><html lang="en"><meta charset="utf-8"><title>Business statement</title>
<style>body{font:16px system-ui,sans-serif;max-width:46rem;margin:2rem auto;padding:0 1rem;color:#161d3d}table{border-collapse:collapse;width:100%}td,th{border:1px solid #cfd9f2;padding:6px 8px;text-align:right}td:first-child,th:first-child{text-align:left}</style>
<h1>${escapeHtml(shop)}</h1><p>Business statement, ${p.from} to ${p.to}. Made on ${dayKey(now)}.</p>
<p><b>Self-reported from the shop's own Smart Kirana khata. Not audited or verified.</b></p>
<table><tr><th>Month</th><th>Sales</th><th>Cash</th><th>UPI</th><th>Udhaar given</th><th>Udhaar received</th><th>Expenses</th></tr>${rows}</table>
<ul><li>Days of records: ${p.days} (sales on ${p.saleDays})</li><li>Average sales per 30 days: ${fmt(p.monthlySales)}</li><li>Share paid by UPI: ${p.digitalPct}%</li><li>Udhaar received back: ${p.recoveryPct === null ? "no udhaar given" : p.recoveryPct + "%"}</li><li>Udhaar still to collect: ${fmt(p.udhaarNow)}</li></ul>
<p>Customer names and numbers are not included.</p></html>`;
}

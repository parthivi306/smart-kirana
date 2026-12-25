// The accountant. The model only says WHAT was asked; every number and sentence here is built by code.
import type { T } from "@/i18n";
import type { Customer, Extraction, Lang, Sku } from "./types";
import { balanceOf, expiryAlerts, lowStock, periodRange, remaining, stockOf, summarise, topItems, type Books } from "./engine";
import { dayKey, daysBetween, fmt, fmtQty } from "./money";
import { matchName } from "./match";

export const skuName = (s: Sku, lang: Lang) => (lang === "hi" ? s.hi : s.en);
export const custName = (c: Customer, lang: Lang) => (lang === "en" ? c.aliases.find((a) => /^[A-Z]/.test(a)) ?? c.name : c.name);
export function when(t: T, day: string, today: string): string {
  const n = daysBetween(today, day);
  return n === 0 ? t("today") : n === 1 ? t("tomorrow") : n === -1 ? t("yesterday") : n > 0 ? t("inDays", { n }) : t("daysAgo", { n: -n });
}
export const expiryText = (t: T, day: string, today: string) => t(day < today ? "expiredWhen" : "expiresWhen", { when: when(t, day, today) });

export function answer(x: Extraction, b: Books, t: T, lang: Lang, owner: boolean, now = Date.now()): string {
  const q = x.question, today = dayKey(now);
  if (!q) return t("a_other");
  const [from, to] = periodRange(q.period, now), period = t(`p_${q.period}`);
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  switch (q.topic) {
    case "sales": { const s = summarise(b, from, to); return cap(t("a_sales", { period, total: fmt(s.sales), cash: fmt(s.cash), upi: fmt(s.upi), udhaar: fmt(s.udhaar) })); }
    case "profit": {
      if (!owner) return t("a_other");
      const s = summarise(b, from, to);
      return cap(t("a_profit", { period, sales: fmt(s.sales), cogs: fmt(s.cogs), loss: fmt(s.loss), expenses: fmt(s.expenses), margin: fmt(s.margin) })) + (s.unknownCostSales ? " " + t("a_unknown", { amt: fmt(s.unknownCostSales) }) : "");
    }
    case "loss": return owner ? t("a_loss", { period, amt: fmt(summarise(b, from, to).loss) }) : t("a_other");
    case "expense": return owner ? t("a_expense", { period, amt: fmt(summarise(b, from, to).expenses) }) : t("a_other");
    case "top": {
      const l = topItems(b, from, to);
      return l.length ? cap(t("a_top", { period, list: l.map((r) => `${skuName(r.sku, lang)} (${fmt(r.amount)})`).join(", ") })) : t("a_top0");
    }
    case "customer": {
      const ids = x.customer ? matchName(x.customer, b.customers, (c) => [c.name, ...c.aliases]) : [];
      if (!ids.length) return x.customer ? t("a_noCustomer", { name: x.customer }) : t("a_other");
      const cs = ids.map((id) => b.customers.find((c) => c.id === id)!);
      if (cs.length > 1) return t("a_whichCustomer", { names: cs.map((c) => custName(c, lang)).join(", ") });
      const amt = balanceOf(cs[0].id, b.txns);
      return t(amt > 0 ? "a_customer" : "a_customer0", { name: custName(cs[0], lang), amt: fmt(amt) });
    }
    case "totalUdhaar": {
      const l = b.customers.map((c) => ({ c, a: balanceOf(c.id, b.txns) })).filter((r) => r.a > 0).sort((p, r) => r.a - p.a);
      return l.length ? t("a_total", { amt: fmt(l.reduce((n, r) => n + r.a, 0)), n: l.length, name: custName(l[0].c, lang), top: fmt(l[0].a) }) : t("a_total0");
    }
    case "reorder": {
      const l = lowStock(b, now).slice(0, 5);
      return l.length ? t("a_reorder", { list: l.map((r) => `${skuName(r.sku, lang)} (${t("left", { q: fmtQty(r.good, r.sku.unit, lang) })})`).join(", ") }) : t("a_reorder0");
    }
    case "expiring": {
      const l = expiryAlerts(b, today).filter((a) => a.days >= 0).slice(0, 5);
      return l.length ? t("a_expiring", { list: l.map((a) => `${skuName(a.sku, lang)} (${when(t, a.batch.expiry!, today)})`).join(", ") }) : t("a_expiring0");
    }
    case "stock": {
      const ids = x.items[0] ? matchName(x.items[0].name, b.skus, (s) => [s.hi, s.en, ...s.aliases]) : [];
      const left = remaining(b.batches, b.txns), ss = ids.map((id) => b.skus.find((s) => s.id === id)!);
      if (!ss.length) return t("a_other");
      return ss.slice(0, 4).map((s) => t("a_stock", { item: skuName(s, lang), q: fmtQty(stockOf(s.id, b.batches, left, today).good, s.unit, lang) })).join(" ");
    }
    default: return t("a_other");
  }
}

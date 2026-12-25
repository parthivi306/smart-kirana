// All shop arithmetic. Pure functions, no database, no AI. Covered by tests/engine.test.ts.
import type { Alloc, Batch, Closing, Customer, Draft, DraftLine, Extraction, LossReason, PayMode, Sku, Txn, Unit } from "./types";
import { addDays, amountFor, basis, dayKey, daysBetween, qtyFor, toBase } from "./money";
import { matchName, suggestNames, sound } from "./match";

export interface Books { skus: Sku[]; batches: Batch[]; txns: Txn[]; customers: Customer[] }

export function active(txns: Txn[]): Txn[] {
  const undone = new Set(txns.filter((t) => t.type === "reversal").map((t) => t.reversesId));
  return txns.filter((t) => t.type !== "reversal" && !undone.has(t.id));
}

/** Quantity left per batch: what came in, minus everything taken out. */
export function remaining(batches: Batch[], txns: Txn[]): Map<string, number> {
  const act = active(txns), live = new Set(act.map((t) => t.id));
  const m = new Map<string, number>();
  for (const b of batches) m.set(b.id, live.has(b.txnId) ? b.qtyIn : 0);
  for (const t of act) if (t.type === "sale" || t.type === "stockLoss")
    for (const l of t.lines) for (const a of l.allocs) m.set(a.batchId, (m.get(a.batchId) ?? 0) - a.qty);
  // Two phones may sell from the same lot before they have seen each other's entries.
  // What that lot cannot cover comes out of the item's other lots, so the total stays true.
  const over = new Map<string, number>();
  for (const b of batches) { const q = m.get(b.id)!; if (q < 0) { over.set(b.skuId, (over.get(b.skuId) ?? 0) - q); m.set(b.id, 0); } }
  if (over.size) for (const b of fefoOrder(batches)) {
    const need = over.get(b.skuId) ?? 0, take = Math.min(need, m.get(b.id)!);
    if (take > 0) { m.set(b.id, m.get(b.id)! - take); over.set(b.skuId, need - take); }
  }
  return m;
}

export const isExpired = (b: Batch, today: string) => !!b.expiry && b.expiry !== "none" && b.expiry < today;
export const SHORT_LIFE = new Set(["dairy", "bread"]);
export const alertWindow = (s: Sku) => (SHORT_LIFE.has(s.category) ? 2 : 15);

const expiryRank = (b: Batch) => (b.expiry && b.expiry !== "none" ? b.expiry : "9999-12-31");
export function fefoOrder(batches: Batch[]): Batch[] {
  return [...batches].sort((a, b) => expiryRank(a).localeCompare(expiryRank(b)) || a.at - b.at);
}
/** First-expiring batch goes out first. Expired batches are never sold. */
export function fefo(batches: Batch[], left: Map<string, number>, qty: number, today: string, includeExpired = false) {
  const allocs: Alloc[] = [];
  let need = qty;
  for (const b of fefoOrder(batches)) {
    if (need <= 0) break;
    if (!includeExpired && isExpired(b, today)) continue;
    const take = Math.min(need, Math.max(0, left.get(b.id) ?? 0));
    if (take > 0) { allocs.push({ batchId: b.id, qty: take, cost: b.cost }); need -= take; }
  }
  return { allocs, short: Math.max(0, need) };
}

export function stockOf(skuId: string, batches: Batch[], left: Map<string, number>, today: string) {
  let good = 0, expired = 0;
  for (const b of batches) if (b.skuId === skuId) {
    const q = Math.max(0, left.get(b.id) ?? 0);
    if (isExpired(b, today)) expired += q; else good += q;
  }
  return { good, expired };
}

/** 20% off, rounded to a whole rupee, never below cost. Null when cost is unknown or there is no room. */
export function suggestDiscount(price: number, cost: number | null): number | null {
  if (cost === null || cost >= price) return null;
  const target = Math.round((price * 0.8) / 100) * 100;
  const v = Math.max(target, Math.ceil(cost / 100) * 100);
  return v < price ? v : null;
}

/** Average base units sold per day over the last 14 days (or since the first sale). */
/** Average sold per day over the last two weeks, for every item, in one pass over the khata. */
export function demandBySku(txns: Txn[], now: number): Map<string, number> {
  const from = now - 14 * 86400000, seen = new Map<string, { qty: number; first: number }>();
  for (const t of active(txns)) if (t.type === "sale" && t.at >= from && t.at <= now)
    for (const l of t.lines) { const x = seen.get(l.skuId) ?? { qty: 0, first: now }; x.qty += l.qty; x.first = Math.min(x.first, t.at); seen.set(l.skuId, x); }
  return new Map([...seen].filter(([, x]) => x.qty > 0).map(([id, x]) => [id, x.qty / Math.max(3, Math.ceil((now - x.first) / 86400000))]));
}
export const dailyDemand = (skuId: string, txns: Txn[], now: number) => demandBySku(txns, now).get(skuId) ?? 0;
export function daysLeft(good: number, demand: number): number | null {
  return demand > 0 ? Math.floor(good / demand) : null;
}

/** What each customer still owes, in one pass over the khata. */
export function balances(txns: Txn[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const t of active(txns)) if (t.customerId) {
    const change = t.type === "sale" ? t.udhaar : t.type === "payment" || t.type === "badDebt" ? -t.total : 0;
    if (change) m.set(t.customerId, (m.get(t.customerId) ?? 0) + change);
  }
  return m;
}
export const balanceOf = (customerId: string, txns: Txn[]) => balances(txns).get(customerId) ?? 0;

export interface Summary {
  expenses: number; sales: number; cash: number; upi: number; udhaar: number; collected: number; count: number;
  cogs: number; loss: number; byReason: Record<LossReason, number>; margin: number;
  /** sales whose cost we do not know, so the margin leaves them out */
  unknownCostSales: number;
}
export function summarise(b: Books, fromDay: string, toDay: string): Summary {
  const s: Summary = {
    expenses: 0, sales: 0, cash: 0, upi: 0, udhaar: 0, collected: 0, count: 0, cogs: 0, loss: 0, margin: 0, unknownCostSales: 0,
    byReason: { expired: 0, damaged: 0, defective: 0, missing: 0, badDebt: 0 },
  };
  const sku = new Map(b.skus.map((x) => [x.id, x]));
  let known = 0;
  for (const t of active(b.txns)) {
    const d = dayKey(t.at);
    if (d < fromDay || d > toDay) continue;
    if (t.type === "sale") {
      s.count++; s.sales += t.total; s.cash += t.cash; s.upi += t.upi; s.udhaar += t.udhaar;
      let lineSum = 0;
      for (const l of t.lines) {
        lineSum += l.amount;
        const u = sku.get(l.skuId)?.unit ?? "pc";
        if (l.short > 0 || l.allocs.some((a) => a.cost === null)) s.unknownCostSales += l.amount;
        else { known += l.amount; s.cogs += l.allocs.reduce((n, a) => n + amountFor(a.cost!, a.qty, u), 0); }
      }
      s.unknownCostSales += Math.max(0, t.total - lineSum);
    } else if (t.type === "payment") { s.collected += t.total; }
    else if (t.type === "expense") s.expenses += t.total;
    else if (t.type === "stockLoss" || t.type === "badDebt") {
      s.loss += t.total; s.byReason[t.reason ?? "missing"] += t.total;
    }
  }
  s.margin = known - s.cogs - s.loss - s.expenses;
  return s;
}

export function dailySales(b: Books, now: number, days = 14): { day: string; total: number }[] {
  const today = dayKey(now), m = new Map<string, number>();
  for (const t of active(b.txns)) if (t.type === "sale") { const d = dayKey(t.at); m.set(d, (m.get(d) ?? 0) + t.total); }
  return Array.from({ length: days }, (_, i) => { const day = addDays(today, i - days + 1); return { day, total: m.get(day) ?? 0 }; });
}
export function topItems(b: Books, from: string, to: string, n = 5): { sku: Sku; qty: number; amount: number }[] {
  const m = new Map<string, { qty: number; amount: number }>();
  for (const t of active(b.txns)) { const d = dayKey(t.at); if (t.type === "sale" && d >= from && d <= to) for (const l of t.lines) { const x = m.get(l.skuId) ?? { qty: 0, amount: 0 }; x.qty += l.qty; x.amount += l.amount; m.set(l.skuId, x); } }
  return [...m].flatMap(([id, x]) => { const sku = b.skus.find((s) => s.id === id); return sku ? [{ sku, ...x }] : []; }).sort((a, c) => c.amount - a.amount).slice(0, n);
}
/** What we owe a wholesaler: goods taken on credit minus what we paid. */
export function supplierBalance(id: string, txns: Txn[]): number {
  return active(txns).reduce((n, t) => (t.supplierId !== id ? n : t.type === "stockIn" ? n + t.udhaar : t.type === "supplierPay" ? n - t.total : n), 0);
}
/** Cash that should be in the box, before adding what it started with. */
export function cashFlow(txns: Txn[], day: string) {
  const f = { sales: 0, collected: 0, expenses: 0, suppliers: 0, net: 0 };
  for (const t of active(txns)) if (dayKey(t.at) === day) {
    if (t.type === "sale") f.sales += t.cash; else if (t.type === "payment") f.collected += t.cash;
    else if (t.type === "expense") f.expenses += t.cash; else if (t.type === "supplierPay" || t.type === "stockIn") f.suppliers += t.cash;
  }
  f.net = f.sales + f.collected - f.expenses - f.suppliers;
  return f;
}
export const lastClosing = (c: Closing[], before: string) => c.filter((x) => x.day < before).sort((a, b) => b.at - a.at)[0];

// ---------- Drafts: from what was heard to a card the owner approves ----------
export const newId = () => crypto.randomUUID();
export const emptyDraft = (kind: Draft["kind"], source: Draft["source"], at = Date.now()): Draft => ({
  id: newId(), kind, at, source, heard: "", lines: [], total: null, cash: null, upi: null, udhaar: null, rest: null,
});
const paise = (r: number | null) => (r === null ? null : Math.round(r * 100));
const unitFor = (u: string | null): Unit => (u === "kg" || u === "g" ? "g" : u === "l" || u === "ml" ? "ml" : "pc");

export function buildDraft(x: Extraction, heard: string, books: Books, source: Draft["source"], at = Date.now(), prices?: Record<string, number>): Draft | null {
  if (x.intent === "question" || x.intent === "unclear") return null;
  const d = emptyDraft(x.intent, source, at);
  Object.assign(d, { heard, prices, total: paise(x.total), cash: paise(x.cash), upi: paise(x.upi), udhaar: paise(x.udhaar), rest: x.rest });
  if (x.intent === "expense") d.expense = x.expense ?? undefined;
  if (x.intent === "stock") d.rest = null; // who was paid is asked on the card
  if (x.intent === "loss") d.reason = x.lossReason ?? undefined;
  if (x.customer) {
    const c = matchName(x.customer, books.customers, (c) => [c.name, ...c.aliases]);
    if (c.length === 1) d.customerId = c[0];
    else { d.customerName = x.customer; d.customerCandidates = c; }
  }
  d.lines = x.items.map((it) => {
    let ids = matchName(it.name, books.skus, (s) => [s.hi, s.en, ...s.aliases]);
    if (ids.length > 1 && it.unit) {
      const fit = ids.filter((id) => books.skus.find((s) => s.id === id)!.unit === unitFor(it.unit));
      if (fit.length) ids = fit;
    }
    const sku = ids.length === 1 ? books.skus.find((s) => s.id === ids[0])! : undefined;
    const line: DraftLine = { key: newId(), spoken: it.name, candidates: ids.length ? ids : suggestNames(it.name, books.skus, (s) => [s.hi, s.en, ...s.aliases]), skuId: sku?.id, qty: null, amount: null };
    const target = sku?.unit ?? unitFor(it.unit);
    line.qty = it.qty === null ? null : toBase(it.qty, it.unit, target);
    const amt = paise(it.amount);
    if (x.intent === "stock") {
      if (amt !== null && line.qty) line.cost = Math.round((amt * basis(target)) / line.qty);
      line.expiry = null;
      if (!ids.length) { line.isNew = true; line.newUnit = target; line.newPrice = null; }
    } else line.amount = amt;
    return line;
  });
  // "Abhinav 2 maggi" has no "ko" or "for": look for a customer we already know anywhere in what was said.
  if (x.intent === "sale" && !x.customer) {
    const itemWords = new Set(books.skus.flatMap((s) => [s.hi, s.en, ...s.aliases]).flatMap((n) => n.split(/\s+/)).map(sound));
    const firstNames = new Set(books.customers.flatMap((c) => [c.name, ...c.aliases]).map((n) => sound(n.split(/\s+/)[0])).filter(Boolean));
    const word = heard.split(/[\s,.]+/).find((w) => firstNames.has(sound(w)) && !itemWords.has(sound(w)));
    if (word) {
      const ids = matchName(word, books.customers, (c) => [c.name, ...c.aliases]);
      if (ids.length === 1) d.customerId = ids[0];
      else { d.customerName = word; d.customerCandidates = ids; }
    }
  }
  return d;
}

export type Problem = "supplier" | "pickItem" | "qty" | "price" | "pay" | "customer" | "mismatch" | "reason" | "amount" | "expired" | "total";
export interface EvalLine { key: string; newPrice?: number; sku?: Sku; unit: Unit; qty: number | null; amount: number | null; allocs: Alloc[]; short: number; problem?: Problem }
export interface Evaluated {
  lines: EvalLine[]; sum: number; total: number; pay: { cash: number; upi: number; udhaar: number };
  problems: Problem[]; ok: boolean;
}
const perishable = new Set(["dairy", "bread", "snacks", "biscuit", "drinks", "oil", "masala", "staples"]);
export const needsExpiry = (s?: Sku) => !s || perishable.has(s.category);

export function evaluate(d: Draft, books: Books, today = dayKey(d.at)): Evaluated {
  const left = remaining(books.batches, books.txns);
  const problems = new Set<Problem>();
  const lines = d.lines.map((l): EvalLine => {
    const sku = books.skus.find((s) => s.id === l.skuId);
    const unit = sku?.unit ?? l.newUnit ?? "pc";
    const out: EvalLine = { key: l.key, sku, unit, qty: l.qty, amount: l.amount, allocs: [], short: 0 };
    const fail = (p: Problem) => { out.problem ??= p; problems.add(p); return out; };
    if (!sku && !((d.kind === "stock" || d.kind === "sale") && l.isNew)) return fail("pickItem");
    if (!sku && d.kind === "sale") {
      // An item we have never stocked: sell it now, with a price he gave. Its cost stays unknown.
      if (!out.qty) return fail("qty");
      out.newPrice = l.newPrice ?? (l.amount ? Math.round((l.amount * basis(unit)) / out.qty) : undefined);
      if (!out.newPrice) return fail("price");
      out.amount = l.amount ?? amountFor(out.newPrice, out.qty, unit); out.short = out.qty;
      return out;
    }
    if (d.kind === "stock") {
      if (!out.qty) return fail("qty");
      if (l.isNew && !l.newPrice) return fail("price");
      out.newPrice = l.newPrice ?? undefined;
      out.amount = l.cost == null ? null : amountFor(l.cost, out.qty, unit);
      return out;
    }
    const mine = books.batches.filter((b) => b.skuId === sku!.id && (!d.batchId || b.id === d.batchId));
    const price = d.prices?.[sku!.id] ?? sku!.price;
    const priceOf = (id: string) => { const b = mine.find((x) => x.id === id); return b?.discount != null ? Math.min(b.discount, price) : price; };
    if (!out.qty && out.amount) {
      const first = fefo(mine, left, 1, today).allocs[0];
      out.qty = qtyFor(out.amount, first ? priceOf(first.batchId) : price, unit);
    }
    if (!out.qty || out.qty <= 0) return fail("qty");
    const f = fefo(mine, left, out.qty, today, d.kind === "loss");
    out.allocs = f.allocs; out.short = f.short;
    for (const a of f.allocs) left.set(a.batchId, left.get(a.batchId)! - a.qty);
    if (d.kind === "loss") {
      out.amount = f.allocs.reduce((n, a) => n + amountFor(a.cost ?? 0, a.qty, unit), 0);
      return f.short > 0 ? fail("qty") : out;
    }
    if (f.short > 0 && stockOf(sku!.id, books.batches, left, today).expired > 0) return fail("expired");
    out.amount ??= f.allocs.reduce((n, a) => n + amountFor(priceOf(a.batchId), a.qty, unit), 0) + amountFor(price, f.short, unit);
    return out;
  });
  const sum = lines.reduce((n, l) => n + (l.amount ?? 0), 0);
  const total = d.kind === "sale" ? d.total ?? sum
      : d.kind === "payment" || d.kind === "expense" || d.kind === "supplierPay" ? d.total ?? (d.cash ?? 0) + (d.upi ?? 0)
    : d.kind === "badDebt" ? d.total ?? 0 : sum;
  const pay = { cash: d.cash ?? 0, upi: d.upi ?? 0, udhaar: d.udhaar ?? 0 };

  if (d.kind === "sale") {
    if (!d.lines.length && !total) problems.add("amount");
    if (d.total !== null && d.lines.length && lines.every((l) => l.amount !== null) && d.total !== sum) problems.add("total");
    const given = pay.cash + pay.upi + pay.udhaar;
    if (d.rest) { pay[d.rest] += total - given; if (total - given < 0) problems.add("mismatch"); }
    else if (d.cash === null && d.upi === null && d.udhaar === null) problems.add("pay");
    else if (given !== total) problems.add("mismatch");
    // A name he said must end up in that person's khata, however it was paid.
    if (!d.customerId && (d.customerName ? d.customerCandidates?.length : pay.udhaar > 0)) problems.add("customer");
  }
  if (d.kind === "stock" && d.rest) { pay[d.rest] = sum; if (d.rest === "udhaar" && !d.supplierId) problems.add("supplier"); }
  if (d.kind === "expense" && !d.expense) problems.add("reason");
  if (d.kind === "supplierPay" && !d.supplierId) problems.add("supplier");
  if (d.kind === "payment" || d.kind === "expense" || d.kind === "supplierPay") {
    if (!total) problems.add("amount");
    if (d.rest) pay[d.rest === "udhaar" ? "cash" : d.rest] += total - pay.cash - pay.upi;
    if (total && pay.cash + pay.upi === 0) problems.add("pay");
    else if (pay.cash + pay.upi !== total) problems.add("mismatch");
    if (d.kind === "payment" && !d.customerId) problems.add("customer");
  }
  if (d.kind === "loss" && !d.reason) problems.add("reason");
  if ((d.kind === "stock" || d.kind === "loss") && !d.lines.length) problems.add("pickItem");
  if (d.kind === "badDebt" && (!d.customerId || !total)) problems.add("customer");
  return { lines, sum, total, pay, problems: [...problems], ok: problems.size === 0 };
}

export function withPayment(d: Draft, mode: PayMode): Draft { return { ...d, cash: null, upi: null, udhaar: null, rest: mode }; }

// ---------- What deserves attention today ----------
export interface ExpiryAlert { batch: Batch; sku: Sku; qty: number; days: number }
export function expiryAlerts(b: Books, today: string): ExpiryAlert[] {
  const left = remaining(b.batches, b.txns), out: ExpiryAlert[] = [];
  for (const batch of b.batches) {
    const sku = b.skus.find((s) => s.id === batch.skuId), qty = left.get(batch.id) ?? 0;
    if (!sku || qty <= 0 || !batch.expiry || batch.expiry === "none") continue;
    const days = daysBetween(today, batch.expiry);
    if (days <= alertWindow(sku)) out.push({ batch, sku, qty, days });
  }
  return out.sort((a, c) => a.days - c.days);
}
export interface LowStock { sku: Sku; good: number; days: number; perDay: number }
export function lowStock(b: Books, now: number, limit = 3): LowStock[] {
  const today = dayKey(now), left = remaining(b.batches, b.txns), demand = demandBySku(b.txns, now), out: LowStock[] = [];
  for (const sku of b.skus) {
    const good = stockOf(sku.id, b.batches, left, today).good, perDay = demand.get(sku.id) ?? 0;
    const days = daysLeft(good, perDay);
    if (days !== null && days <= limit) out.push({ sku, good, days, perDay });
  }
  return out.sort((a, c) => a.days - c.days || c.perDay * c.sku.price / basis(c.sku.unit) - a.perDay * a.sku.price / basis(a.sku.unit));
}
/** Enough for a week, rounded to amounts a wholesaler sells. */
export function orderList(b: Books, now: number): (LowStock & { order: number })[] {
  return lowStock(b, now, 5).map((l) => { const need = Math.max(0, l.perDay * 7 - l.good), step = l.sku.unit === "pc" ? 1 : 5000; return { ...l, order: Math.max(step, Math.ceil(need / step) * step) }; });
}
export type Task = { kind: "collect"; customer: Customer; amount: number } | { kind: "expiry"; alert: ExpiryAlert } | { kind: "reorder"; low: LowStock };
/** One of each kind first, then fill up to three. */
export function threeTasks(b: Books, now: number): Task[] {
  const today = dayKey(now), owed = balances(b.txns);
  const due = b.customers.map((c) => ({ kind: "collect" as const, customer: c, amount: owed.get(c.id) ?? 0 }))
    .filter((x) => x.amount > 0)
    .sort((x, y) => Number((y.customer.promised ?? "9999") <= today) - Number((x.customer.promised ?? "9999") <= today) || y.amount - x.amount);
  const exp = expiryAlerts(b, today).map((alert) => ({ kind: "expiry" as const, alert }));
  const low = lowStock(b, now).map((l) => ({ kind: "reorder" as const, low: l }));
  const out: Task[] = [];
  for (let i = 0; i < 3 && out.length < 3; i++) for (const list of [due, exp, low]) if (list[i] && out.length < 3) out.push(list[i]);
  return out;
}
export function periodRange(p: "today" | "week" | "month", now: number): [string, string] {
  const t = dayKey(now);
  return p === "today" ? [t, t] : p === "week" ? [addDays(t, -6), t] : [t.slice(0, 8) + "01", t];
}

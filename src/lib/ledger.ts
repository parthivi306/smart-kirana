import { db, DEFAULTS } from "./db";
import { balanceOf, evaluate, newId, type Books } from "./engine";
import { sound } from "./match";
import type { Actor, Batch, Customer, Draft, Sku, Txn, TxnType } from "./types";

export async function loadBooks(): Promise<Books> {
  const [skus, batches, txns, customers] = await Promise.all([db.skus.toArray(), db.batches.toArray(), db.txns.toArray(), db.customers.toArray()]);
  return { skus, batches, txns, customers };
}

/** The only way into the ledger. Re-checks everything against fresh data inside one transaction. */
export async function approve(draft: Draft, actor: Actor): Promise<Txn> {
  return db.transaction("rw", db.skus, db.batches, db.txns, db.customers, async () => {
    // Approving twice (double tap) must not record twice.
    const done = await db.txns.get(draft.id);
    if (done) return done;
    const books = await loadBooks();
    const d = { ...draft }, ev = evaluate(d, books);
    if (!ev.ok) throw new Error("incomplete: " + ev.problems.join(","));
    if (d.kind === "sale" && !d.customerId && d.customerName) {
      const c: Customer = { id: newId(), name: d.customerName, aliases: [], lang: "hi" };
      await db.customers.add(c); d.customerId = c.id;
    }
    const type: TxnType = d.kind === "stock" ? "stockIn" : d.kind === "loss" ? "stockLoss" : d.kind;
    const txn: Txn = {
      id: d.id, type, at: d.at, recordedAt: Date.now(), total: ev.total, ...ev.pay, actor, source: d.source,
      heard: d.heard || undefined, customerId: d.customerId, reason: d.kind === "badDebt" ? "badDebt" : d.reason, supplierId: d.supplierId, expense: d.expense, lines: [],
    };
    for (let i = 0; i < ev.lines.length; i++) {
      const e = ev.lines[i], l = d.lines[i];
      let sku = e.sku;
      if (!sku) {
        const name = l.spoken.trim();
        sku = { id: newId(), code: "N" + String(books.skus.length + i + 1).padStart(3, "0"), hi: name, en: name, aliases: [sound(name)], unit: l.newUnit ?? "pc", price: e.newPrice!, category: "other" } satisfies Sku;
        await db.skus.add(sku);
      }
      txn.lines.push({ skuId: sku.id, qty: e.qty!, amount: e.amount ?? 0, allocs: e.allocs, short: e.short });
      if (type === "stockIn") {
        const b: Batch = { id: newId(), skuId: sku.id, txnId: txn.id, qtyIn: e.qty!, cost: l.cost ?? null, discount: null, expiry: l.expiry ?? null, at: d.at };
        await db.batches.add(b);
      }
    }
    await db.txns.add(txn);
    return txn;
  });
}

/** Undo never deletes. It adds an entry that cancels the first one. */
export async function undo(id: string, actor: Actor) {
  if (actor !== "owner") throw new Error("ownerOnly");
  await db.transaction("rw", db.txns, async () => {
    const t = await db.txns.get(id);
    if (!t || t.type === "reversal") return;
    if (await db.txns.filter((x) => x.reversesId === id).first()) return;
    await db.txns.add({ ...t, id: newId(), type: "reversal", reversesId: id, recordedAt: Date.now(), at: Date.now(), actor });
  });
}

/** Reminders are checked when the app opens: a web app cannot run on a schedule while closed. */
export async function runDueJobs(today: string, summaryText: string, remindText: (c: Customer, amount: number) => string) {
  await db.transaction("rw", db.settings, db.outbox, db.customers, db.txns, async () => {
    const s = { ...DEFAULTS, ...(await db.settings.get("main")) };
    if (s.plan !== "pro" || s.lastJobs === today) return;
    const txns = await db.txns.toArray();
    for (const c of await db.customers.toArray()) {
      const amount = balanceOf(c.id, txns);
      if (amount > 0 && c.promised && c.promised <= today)
        await db.outbox.add({ id: newId(), at: Date.now(), to: c.name, text: remindText(c, amount), kind: "reminder" });
    }
    await db.outbox.add({ id: newId(), at: Date.now(), to: "", text: summaryText, kind: "summary" });
    await db.settings.put({ ...s, lastJobs: today });
  });
}

const TABLES = ["skus", "batches", "txns", "customers", "distributors", "outbox", "referrals", "closings", "loans"] as const;
export async function makeBackup(): Promise<Blob> {
  const data: Record<string, unknown> = { app: "smart-kirana", version: 1, madeAt: new Date().toISOString() };
  for (const t of TABLES) data[t] = await db.table(t).toArray();
  return new Blob([JSON.stringify(data)], { type: "application/json" });
}
export async function restoreBackup(file: Blob) {
  const data = JSON.parse(await file.text());
  if (data?.app !== "smart-kirana" || data.version !== 1 || (data.closings ??= [], data.loans ??= [], TABLES).some((t) => !Array.isArray(data[t]) || data[t].some((r: { id?: unknown }) => typeof r?.id !== "string"))) throw new Error("notBackup");
  await db.transaction("rw", [...TABLES.map((t) => db.table(t)), db.sync, db.settings], async () => {
    for (const t of TABLES) { await db.table(t).clear(); await db.table(t).bulkAdd(data[t]); }
    // Compare everything with the online copy again.
    await db.sync.clear();
    await db.settings.where("id").equals("main").modify({ cursor: 0 });
  });
}

/**
 * Copies the khata between a phone and the database. Every query is tied to the signed-in shop.
 * Entries are only ever added (the ledger is append-only). Other rows: the last write wins.
 */
import { z } from "zod";
import type { Db } from "./database";

export const MAX_ROWS = 600, PAGE = 1500;
const id = z.string().min(1).max(80), str = z.string().max(300), opt = z.string().max(1000).nullish();
const int = z.number().int().min(-Number.MAX_SAFE_INTEGER).max(Number.MAX_SAFE_INTEGER), list = z.array(str).max(80);
const lines = z.array(z.object({ skuId: id, qty: int, amount: int, short: int, allocs: z.array(z.object({ batchId: str, qty: int, cost: int.nullable() })).max(100) })).max(200);

const rows = <T extends z.ZodType>(t: T) => z.array(t).max(MAX_ROWS).default([]);
export const Push = z.object({
  since: int.min(0),
  rows: z.object({
    skus: rows(z.object({ id, code: str, hi: str, en: str, aliases: list, unit: z.enum(["g", "ml", "pc"]), price: int.min(0), category: str, barcode: opt })),
    customers: rows(z.object({ id, name: str, aliases: list, phone: opt, lang: z.enum(["hi", "en"]), promised: opt })),
    distributors: rows(z.object({ id, name: str, phone: opt, categories: list, demo: z.boolean() })),
    txns: rows(z.object({
      id, type: z.enum(["sale", "stockIn", "payment", "stockLoss", "badDebt", "expense", "supplierPay", "reversal"]), at: int, recordedAt: int,
      total: int, cash: int, upi: int, udhaar: int, customerId: opt, supplierId: opt, expense: opt, reversesId: opt, reason: opt,
      actor: z.enum(["owner", "helper"]), source: z.enum(["voice", "photo", "tap", "demo"]), heard: z.string().max(2000).nullish(), lines,
    })),
    batches: rows(z.object({ id, skuId: id, txnId: str, qtyIn: int, cost: int.nullable(), discount: int.nullable(), expiry: z.string().max(20).nullable(), at: int })),
    closings: rows(z.object({ id, at: int, day: str, opening: int, expected: int, counted: int })),
    loans: rows(z.object({ id, at: int, lender: str, amount: int.min(0), months: int.min(1).max(60), status: str })),
  }),
});
type Name = keyof z.infer<typeof Push>["rows"];
type Kind = "text" | "int" | "json" | "bool";
interface Spec { table: string; cols: [field: string, column: string, kind: Kind][]; keepNull?: string[] }
const c = (field: string, column = field, kind: Kind = "text"): [string, string, Kind] => [field, column, kind];
/** In this order, so a row is written after the rows it points to. */
const SPEC: Record<Name, Spec> = {
  skus: { table: "items", cols: [c("code"), c("hi", "name_hi"), c("en", "name_en"), c("aliases", "aliases", "json"), c("unit"), c("price", "price_paise", "int"), c("category"), c("barcode")] },
  customers: { table: "customers", cols: [c("name"), c("aliases", "aliases", "json"), c("phone"), c("lang"), c("promised")] },
  distributors: { table: "suppliers", cols: [c("name"), c("phone"), c("categories", "categories", "json"), c("demo", "demo", "bool")] },
  txns: { table: "entries", cols: [c("type"), c("at", "at", "int"), c("recordedAt", "recorded_at", "int"), c("total", "total_paise", "int"), c("cash", "cash_paise", "int"), c("upi", "upi_paise", "int"), c("udhaar", "udhaar_paise", "int"), c("customerId", "customer_id"), c("supplierId", "supplier_id"), c("expense"), c("reversesId", "reverses_id"), c("reason"), c("actor"), c("source"), c("heard")] },
  batches: { table: "batches", keepNull: ["cost", "discount", "expiry"], cols: [c("skuId", "item_id"), c("txnId", "entry_id"), c("qtyIn", "qty_in", "int"), c("cost", "cost_paise", "int"), c("discount", "discount_paise", "int"), c("expiry"), c("at", "at", "int")] },
  closings: { table: "closings", cols: [c("at", "at", "int"), c("day"), c("opening", "opening_paise", "int"), c("expected", "expected_paise", "int"), c("counted", "counted_paise", "int")] },
  loans: { table: "loan_requests", cols: [c("at", "at", "int"), c("lender"), c("amount", "amount_paise", "int"), c("months", "months", "int"), c("status")] },
};
const NAMES = Object.keys(SPEC) as Name[];
type Row = Record<string, unknown>;

async function write(q: Db["query"], shop: string, rev: number, name: Name, row: Row) {
  const { table, cols } = SPEC[name];
  const names = ["shop_id", "id", "rev", ...cols.map((x) => x[1])];
  const values = [shop, row.id, rev, ...cols.map(([f, , k]) => (row[f] == null ? null : k === "json" ? JSON.stringify(row[f]) : row[f]))];
  const insert = `INSERT INTO ${table} (${names.join(",")}) VALUES (${names.map((_, i) => `$${i + 1}`).join(",")}) ON CONFLICT (shop_id, id) `;
  if (name !== "txns") return void (await q(insert + `DO UPDATE SET ${names.slice(2).map((n) => `${n} = EXCLUDED.${n}`).join(", ")}`, values));
  // An entry that is already written is never changed.
  const added = await q(insert + "DO NOTHING RETURNING id", values);
  if (added.length) for (const [n, l] of (row.lines as z.infer<typeof lines>).entries())
    await q("INSERT INTO entry_lines (shop_id, entry_id, line_no, item_id, qty, amount_paise, short_qty, allocs) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)", [shop, row.id, n, l.skuId, l.qty, l.amount, l.short, JSON.stringify(l.allocs)]);
}

function read(name: Name, r: Row): Row {
  const { cols, keepNull } = SPEC[name], out: Row = { id: r.id };
  for (const [field, column, kind] of cols) {
    const v = r[column];
    if (v === null || v === undefined) { if (keepNull?.includes(field)) out[field] = null; continue; }
    out[field] = kind === "int" ? Number(v) : v;
  }
  return out;
}

export interface Pulled { rev: number; upto: number; more: boolean; rows: Record<Name, Row[]> }
export async function sync(db: Db, shop: string, input: z.infer<typeof Push>): Promise<Pulled> {
  return db.tx(async (q) => {
    const [s] = await q<{ rev: string | number }>("SELECT rev FROM shops WHERE id = $1 FOR UPDATE", [shop]);
    let rev = Number(s.rev);
    const count = NAMES.reduce((n, k) => n + input.rows[k].length, 0);
    if (count > MAX_ROWS) throw new Error("tooMany");
    if (count) {
      rev += 1;
      for (const name of NAMES) for (const row of input.rows[name]) await write(q, shop, rev, name, row as Row);
      await q("UPDATE shops SET rev = $2 WHERE id = $1", [shop, rev]);
    }
    // Send back what is newer than the phone has, a page at a time. One upload is never split.
    const groups = await q<{ rev: string | number; n: string | number }>(
      `SELECT rev, sum(n) AS n FROM (${NAMES.map((k) => `SELECT rev, count(*) AS n FROM ${SPEC[k].table} WHERE shop_id = $1 AND rev > $2 GROUP BY rev`).join(" UNION ALL ")}) x GROUP BY rev ORDER BY rev`, [shop, input.since]);
    let upto = input.since, size = 0;
    for (const g of groups) { if (size && size + Number(g.n) > PAGE) break; size += Number(g.n); upto = Number(g.rev); }
    const more = groups.length > 0 && upto < Number(groups.at(-1)!.rev);
    const out = {} as Record<Name, Row[]>;
    for (const name of NAMES) out[name] = (await q<Row>(`SELECT * FROM ${SPEC[name].table} WHERE shop_id = $1 AND rev > $2 AND rev <= $3 ORDER BY id`, [shop, input.since, upto])).map((r) => read(name, r));
    if (out.txns.length) {
      const all = await q<Row>("SELECT l.* FROM entry_lines l JOIN entries e ON e.shop_id = l.shop_id AND e.id = l.entry_id WHERE l.shop_id = $1 AND e.rev > $2 AND e.rev <= $3 ORDER BY l.entry_id, l.line_no", [shop, input.since, upto]);
      const by = new Map<unknown, Row[]>();
      for (const l of all) (by.get(l.entry_id) ?? by.set(l.entry_id, []).get(l.entry_id)!).push({ skuId: l.item_id, qty: Number(l.qty), amount: Number(l.amount_paise), short: Number(l.short_qty), allocs: l.allocs });
      for (const t of out.txns) t.lines = by.get(t.id) ?? [];
    }
    return { rev, upto: more ? upto : rev, more, rows: out };
  });
}

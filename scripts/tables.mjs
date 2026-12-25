// Shows the database tables, a few rows of each and one joined query. Run: npm run tables (or tables.bat).
// On a laptop it reads a copy of the database, so it is safe while the app is running.
// PIN, recovery and session hashes are never printed.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const url = process.env.DATABASE_URL || process.env.POSTGRES_URL, dir = process.env.PGLITE_DIR || ".data/pg";
let query, close;
if (url) {
  const { default: pg } = await import("pg");
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  query = async (sql) => (await client.query(sql)).rows;
  close = () => client.end();
} else {
  if (!fs.existsSync(dir)) { console.log("No database yet. Start the app and create an account first."); process.exit(0); }
  const copy = fs.mkdtempSync(path.join(os.tmpdir(), "kirana-tables-"));
  fs.cpSync(dir, copy, { recursive: true });
  fs.rmSync(path.join(copy, "postmaster.pid"), { force: true });
  const { PGlite } = await import("@electric-sql/pglite");
  const db = new PGlite(copy);
  query = async (sql) => (await db.query(sql)).rows;
  close = async () => { await db.close(); fs.rmSync(copy, { recursive: true, force: true }); };
}

/** The columns worth showing on a narrow screen. */
const TABLES = {
  shops: "name, phone, upi_id, rev",
  sessions: "left(shop_id, 8) AS shop, expires_at",
  items: "code, name_en, name_hi, unit, price_paise, category",
  customers: "name, phone, lang, promised",
  suppliers: "name, phone",
  entries: "type, total_paise, cash_paise, upi_paise, udhaar_paise, source",
  entry_lines: "left(entry_id, 8) AS entry, line_no, left(item_id, 8) AS item, qty, amount_paise",
  batches: "left(item_id, 8) AS item, qty_in, cost_paise, expiry",
  closings: "day, expected_paise, counted_paise",
  loan_requests: "lender, amount_paise, months, status",
};
try {
  console.log(`PostgreSQL ${url ? "server" : "on this laptop (PGlite)"}. Money is stored in paise, quantity in g, ml or pieces.`);
  for (const [table, columns] of Object.entries(TABLES)) {
    const [{ n }] = await query(`SELECT count(*) AS n FROM ${table}`);
    console.log(`\n=== ${table}: ${n} rows ===`);
    if (Number(n)) console.table(await query(`SELECT ${columns} FROM ${table} LIMIT 5`));
  }
  console.log("\n=== A joined query: what sold the most (cancelled sales left out) ===");
  console.table(await query(`SELECT s.name AS shop, i.name_en AS item, sum(l.amount_paise) / 100 AS rupees
    FROM entry_lines l
    JOIN entries e ON e.shop_id = l.shop_id AND e.id = l.entry_id
    JOIN items i ON i.shop_id = l.shop_id AND i.id = l.item_id
    JOIN shops s ON s.id = l.shop_id
    WHERE e.type = 'sale' AND NOT EXISTS (SELECT 1 FROM entries r WHERE r.shop_id = e.shop_id AND r.reverses_id = e.id)
    GROUP BY s.name, i.name_en ORDER BY rupees DESC LIMIT 5`));
} catch (e) {
  console.log("Could not read the database:", e.message);
  process.exitCode = 1;
} finally { await close(); }

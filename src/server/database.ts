/**
 * The relational database (PostgreSQL). With DATABASE_URL it uses that server; on a laptop without one
 * it runs PostgreSQL inside this process (PGlite) and keeps the files in .data/. Same SQL for both.
 */
export interface Db {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
  /** All or nothing. */
  tx<T>(fn: (q: Db["query"]) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS shops (
  id text PRIMARY KEY, name text NOT NULL, phone text NOT NULL UNIQUE,
  pin_hash text NOT NULL, recovery_hash text NOT NULL, upi_id text,
  rev bigint NOT NULL DEFAULT 0, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash text PRIMARY KEY, shop_id text NOT NULL REFERENCES shops(id) ON DELETE CASCADE, expires_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS login_failures (key text NOT NULL, at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS login_failures_key ON login_failures (key, at);

CREATE TABLE IF NOT EXISTS items (
  shop_id text NOT NULL REFERENCES shops(id) ON DELETE CASCADE, id text NOT NULL, rev bigint NOT NULL,
  code text NOT NULL, name_hi text NOT NULL, name_en text NOT NULL, aliases jsonb NOT NULL,
  unit text NOT NULL CHECK (unit IN ('g','ml','pc')), price_paise bigint NOT NULL CHECK (price_paise >= 0),
  category text NOT NULL, barcode text,
  PRIMARY KEY (shop_id, id)
);
CREATE TABLE IF NOT EXISTS customers (
  shop_id text NOT NULL REFERENCES shops(id) ON DELETE CASCADE, id text NOT NULL, rev bigint NOT NULL,
  name text NOT NULL, aliases jsonb NOT NULL, phone text, lang text NOT NULL, promised text,
  PRIMARY KEY (shop_id, id)
);
CREATE TABLE IF NOT EXISTS suppliers (
  shop_id text NOT NULL REFERENCES shops(id) ON DELETE CASCADE, id text NOT NULL, rev bigint NOT NULL,
  name text NOT NULL, phone text, categories jsonb NOT NULL, demo boolean NOT NULL,
  PRIMARY KEY (shop_id, id)
);
CREATE TABLE IF NOT EXISTS entries (
  shop_id text NOT NULL REFERENCES shops(id) ON DELETE CASCADE, id text NOT NULL, rev bigint NOT NULL,
  type text NOT NULL CHECK (type IN ('sale','stockIn','payment','stockLoss','badDebt','expense','supplierPay','reversal')),
  at bigint NOT NULL, recorded_at bigint NOT NULL,
  total_paise bigint NOT NULL, cash_paise bigint NOT NULL, upi_paise bigint NOT NULL, udhaar_paise bigint NOT NULL,
  customer_id text, supplier_id text, expense text, reverses_id text, reason text,
  actor text NOT NULL, source text NOT NULL, heard text,
  PRIMARY KEY (shop_id, id),
  FOREIGN KEY (shop_id, customer_id) REFERENCES customers (shop_id, id) DEFERRABLE INITIALLY DEFERRED,
  FOREIGN KEY (shop_id, supplier_id) REFERENCES suppliers (shop_id, id) DEFERRABLE INITIALLY DEFERRED
);
CREATE TABLE IF NOT EXISTS entry_lines (
  shop_id text NOT NULL, entry_id text NOT NULL, line_no integer NOT NULL,
  item_id text NOT NULL, qty bigint NOT NULL, amount_paise bigint NOT NULL, short_qty bigint NOT NULL, allocs jsonb NOT NULL,
  PRIMARY KEY (shop_id, entry_id, line_no),
  FOREIGN KEY (shop_id, entry_id) REFERENCES entries (shop_id, id) ON DELETE CASCADE,
  FOREIGN KEY (shop_id, item_id) REFERENCES items (shop_id, id) DEFERRABLE INITIALLY DEFERRED
);
CREATE TABLE IF NOT EXISTS batches (
  shop_id text NOT NULL REFERENCES shops(id) ON DELETE CASCADE, id text NOT NULL, rev bigint NOT NULL,
  item_id text NOT NULL, entry_id text NOT NULL, qty_in bigint NOT NULL, cost_paise bigint, discount_paise bigint, expiry text, at bigint NOT NULL,
  PRIMARY KEY (shop_id, id),
  FOREIGN KEY (shop_id, item_id) REFERENCES items (shop_id, id) DEFERRABLE INITIALLY DEFERRED
);
CREATE TABLE IF NOT EXISTS closings (
  shop_id text NOT NULL REFERENCES shops(id) ON DELETE CASCADE, id text NOT NULL, rev bigint NOT NULL,
  at bigint NOT NULL, day text NOT NULL, opening_paise bigint NOT NULL, expected_paise bigint NOT NULL, counted_paise bigint NOT NULL,
  PRIMARY KEY (shop_id, id)
);
CREATE TABLE IF NOT EXISTS loan_requests (
  shop_id text NOT NULL REFERENCES shops(id) ON DELETE CASCADE, id text NOT NULL, rev bigint NOT NULL,
  at bigint NOT NULL, lender text NOT NULL, amount_paise bigint NOT NULL, months integer NOT NULL, status text NOT NULL,
  PRIMARY KEY (shop_id, id)
);
`;

type Run = (sql: string, params?: unknown[]) => Promise<{ rows: unknown[] }>;
const wrap = (run: Run) => (async (sql: string, params?: unknown[]) => (await run(sql, params)).rows) as Db["query"];

/** dir: a folder, or "memory://" for tests. */
export async function openLocal(dir: string): Promise<Db> {
  const { PGlite } = await import("@electric-sql/pglite");
  if (!dir.startsWith("memory://")) (await import("node:fs")).mkdirSync(dir, { recursive: true });
  const pg = new PGlite(dir);
  await pg.exec(SCHEMA);
  return {
    query: wrap((s, p) => pg.query(s, p)),
    tx: (fn) => pg.transaction((t) => fn(wrap((s, p) => t.query(s, p)))) as Promise<never>,
    close: () => pg.close(),
  };
}

export async function openServer(url: string): Promise<Db> {
  const { default: pg } = await import("pg");
  const pool = new pg.Pool({ connectionString: url, max: 3 });
  await pool.query(SCHEMA);
  return {
    query: wrap((s, p) => pool.query(s, p)),
    async tx(fn) {
      const c = await pool.connect();
      try {
        await c.query("BEGIN");
        const out = await fn(wrap((s, p) => c.query(s, p)));
        await c.query("COMMIT");
        return out;
      } catch (e) {
        await c.query("ROLLBACK").catch(() => {});
        throw e;
      } finally { c.release(); }
    },
    close: () => pool.end(),
  };
}

const globalDb = globalThis as unknown as { kiranaDb?: Promise<Db> | null };
/** null = no database is set up, so accounts are switched off and the app still works on the phone. */
export function getDb(): Promise<Db> | null {
  if (globalDb.kiranaDb) return globalDb.kiranaDb;
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  // A hosted copy has no disk that lasts, so the built-in database is only for this computer.
  if (!url && process.env.VERCEL) return null;
  globalDb.kiranaDb = (url ? openServer(url) : openLocal(process.env.PGLITE_DIR ?? ".data/pg")).catch((e) => { globalDb.kiranaDb = null; throw e; });
  return globalDb.kiranaDb;
}

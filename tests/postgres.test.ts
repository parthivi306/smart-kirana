/**
 * The same account and copy code, spoken to a PostgreSQL server over the network protocol,
 * which is how a hosted database is reached. (The server here is PGlite behind a socket.)
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { openServer, type Db } from "@/server/database";
import { deleteAccount, signIn, signUp } from "@/server/accounts";
import { Push, sync } from "@/server/sync";

const PORT = 54000 + Math.floor(Math.random() * 900);
let pg: PGlite, server: PGLiteSocketServer, db: Db;
beforeAll(async () => {
  pg = new PGlite("memory://"); await pg.waitReady;
  server = new PGLiteSocketServer({ db: pg, port: PORT, maxConnections: 5 }); await server.start();
  db = await openServer(`postgresql://postgres@127.0.0.1:${PORT}/postgres`);
}, 60_000);
afterAll(async () => { await db.close(); await server.stop(); await pg.close(); });

const item = { id: "i1", code: "C1", hi: "चीनी", en: "Sugar", aliases: ["cheeni"], unit: "g", price: 4500, category: "staples" };
const sale = (id: string, extra: object = {}) => ({ id, type: "sale", at: 1_790_000_000_000, recordedAt: 1_790_000_000_000, total: 4500, cash: 4500, upi: 0, udhaar: 0, actor: "owner", source: "tap", lines: [{ skuId: "i1", qty: 1000, amount: 4500, short: 0, allocs: [] }], ...extra });

describe("with a PostgreSQL server", () => {
  it("signs up, copies, reads back numbers as numbers, rolls back and deletes", async () => {
    const a = await signUp(db, { shop: "Server Shop", phone: "9812345678", pin: "482913" }, "t");
    if (!a.ok) throw new Error(a.error);
    expect((await signIn(db, { phone: "9812345678", pin: "482913" }, "t")).ok).toBe(true);
    const id = a.shop.id, up = await sync(db, id, Push.parse({ since: 0, rows: { skus: [item], txns: [sale("t1")] } }));
    expect(up.rows.txns[0]).toMatchObject({ total: 4500, at: 1_790_000_000_000, lines: [{ qty: 1000, amount: 4500 }] });
    expect(up.rows.skus[0]).toMatchObject({ price: 4500, hi: "चीनी", aliases: ["cheeni"] });
    // A line that points at an item which does not exist: the whole upload is refused.
    await expect(sync(db, id, Push.parse({ since: 0, rows: { txns: [sale("t2", { lines: [{ skuId: "ghost", qty: 1, amount: 1, short: 0, allocs: [] }] })] } }))).rejects.toThrow();
    expect((await sync(db, id, Push.parse({ since: 0, rows: {} }))).rows.txns.map((x) => x.id)).toEqual(["t1"]);
    expect((await deleteAccount(db, a.shop, "482913", "t")).ok).toBe(true);
    expect(Number((await db.query<{ n: string }>("SELECT count(*) AS n FROM entry_lines WHERE shop_id = $1", [id]))[0].n)).toBe(0);
  }, 30_000);
  it("two phones uploading at once both get through", async () => {
    const a = await signUp(db, { shop: "Busy Shop", phone: "9812345679", pin: "482913" }, "t");
    if (!a.ok) throw new Error(a.error);
    await sync(db, a.shop.id, Push.parse({ since: 0, rows: { skus: [item] } }));
    await Promise.all(["p1", "p2", "p3"].map((x) => sync(db, a.shop.id, Push.parse({ since: 0, rows: { txns: [sale(x)] } }))));
    const all = await sync(db, a.shop.id, Push.parse({ since: 0, rows: {} }));
    expect(all.rows.txns.map((x) => x.id)).toEqual(["p1", "p2", "p3"]);
    expect(all.rev).toBe(4);
  }, 30_000);
});

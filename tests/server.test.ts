import "fake-indexeddb/auto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { openLocal, type Db } from "@/server/database";
import { deleteAccount, resetPin, setUpi, shopFor, signIn, signOut, signUp, type Shop } from "@/server/accounts";
import { MAX_ROWS, PAGE, Push, sync } from "@/server/sync";
import { db as phone, patchSettings } from "@/lib/db";
import { approve, loadBooks, undo } from "@/lib/ledger";
import { attach, canonical, forgetShop, hasOwnData, pending, remoteRev, syncNow, type Answer, type Send, type ShopInfo } from "@/lib/sync";
import { seedDemo } from "@/lib/seed";
import { balanceOf, buildDraft } from "@/lib/engine";
import { readBasic } from "@/server/reader";

let db: Db;
beforeAll(async () => { db = await openLocal("memory://"); }, 60_000);
afterAll(() => db.close());

let n = 0;
const num = () => `98${String(++n).padStart(8, "0")}`;
async function shop(name = "Sharma Store") {
  const phoneNo = num(), r = await signUp(db, { shop: name, phone: phoneNo, pin: "482913" }, `net-${n}`);
  if (!r.ok) throw new Error(r.error);
  return { ...r, phone: phoneNo };
}
const count = async (table: string, id: string) => Number((await db.query<{ n: string }>(`SELECT count(*) AS n FROM ${table} WHERE shop_id = $1`, [id]))[0].n);
const push = (id: string, rows: object, since = 0) => sync(db, id, Push.parse({ since, rows }));
const sale = (id: string, extra: object = {}) => ({ id, type: "sale", at: 1, recordedAt: 1, total: 4500, cash: 4500, upi: 0, udhaar: 0, actor: "owner", source: "tap", lines: [{ skuId: "i1", qty: 1000, amount: 4500, short: 0, allocs: [] }], ...extra });
const item = { id: "i1", code: "C1", hi: "चीनी", en: "Sugar", aliases: ["cheeni"], unit: "g", price: 4500, category: "staples" };

describe("sign up and sign in", () => {
  it("creates a shop, signs it in and stores no PIN in the clear", async () => {
    const a = await shop();
    expect(a.recovery).toMatch(/^\d{10}$/);
    expect((await shopFor(db, a.token))?.name).toBe("Sharma Store");
    const [row] = await db.query<{ pin_hash: string }>("SELECT pin_hash FROM shops WHERE id = $1", [a.shop.id]);
    expect(row.pin_hash).not.toContain("482913");
    const [s] = await db.query<{ token_hash: string }>("SELECT token_hash FROM sessions WHERE shop_id = $1", [a.shop.id]);
    expect(s.token_hash).not.toBe(a.token);
  });
  it.each([
    [{ shop: "", phone: "9800000001", pin: "482913" }, "shop"],
    [{ shop: "A", phone: "12345", pin: "482913" }, "phone"],
    [{ shop: "A", phone: "5800000001", pin: "482913" }, "phone"],
    [{ shop: "A", phone: "9800000001", pin: "12" }, "pin"],
    [{ shop: "A", phone: "9800000001", pin: "111111" }, "easyPin"],
    [{ shop: "A", phone: "9800000001", pin: "123456" }, "easyPin"],
    [null, "badRequest"],
  ])("refuses %j", async (input, error) => expect(await signUp(db, input)).toEqual({ ok: false, error }));
  it("allows one account per number", async () => {
    const a = await shop();
    expect(await signUp(db, { shop: "Other", phone: a.phone, pin: "739104" }, "net-dup")).toEqual({ ok: false, error: "taken" });
  });
  it("keeps hostile text as text", async () => {
    const name = "x'); DROP TABLE shops;--", a = await shop(name);
    expect((await shopFor(db, a.token))?.name).toBe(name);
  });
  it("gives the same answer for a wrong PIN and an unknown number", async () => {
    const a = await shop();
    expect(await signIn(db, { phone: a.phone, pin: "000001" }, "ip-a")).toEqual({ ok: false, error: "wrong" });
    expect(await signIn(db, { phone: "9700000000", pin: "000001" }, "ip-b")).toEqual({ ok: false, error: "wrong" });
    expect((await signIn(db, { phone: a.phone, pin: "482913" }, "ip-a")).ok).toBe(true);
  });
  it("stops a guesser after five wrong tries without locking the owner out", async () => {
    const a = await shop();
    for (let i = 0; i < 5; i++) await signIn(db, { phone: a.phone, pin: "000001" }, "ip-thief");
    expect(await signIn(db, { phone: a.phone, pin: "482913" }, "ip-thief")).toEqual({ ok: false, error: "locked" });
    expect((await signIn(db, { phone: a.phone, pin: "482913" }, "ip-home")).ok).toBe(true);
  });
  it("locks the number when guesses come from many networks", async () => {
    const a = await shop();
    for (let i = 0; i < 20; i++) await signIn(db, { phone: a.phone, pin: "000001" }, `ip-many-${i % 5}`);
    expect(await signIn(db, { phone: a.phone, pin: "482913" }, "ip-new")).toEqual({ ok: false, error: "locked" });
  }, 30_000);
  it("does not let strangers on the same network lock him out, and slows mass sign-ups", async () => {
    const a = await shop();
    for (let i = 0; i < 12; i++) await signIn(db, { phone: `91000000${10 + i}`, pin: "000001" }, "shared-net");
    expect((await signIn(db, { phone: a.phone, pin: "482913" }, "shared-net")).ok).toBe(true);
    for (let i = 0; i < 10; i++) await signUp(db, { shop: "S", phone: num(), pin: "482913" }, "bot");
    expect(await signUp(db, { shop: "S", phone: num(), pin: "482913" }, "bot")).toEqual({ ok: false, error: "locked" });
  }, 30_000);
  it("resets a forgotten PIN with the recovery code and ends old sign-ins", async () => {
    const a = await shop();
    expect(await resetPin(db, { phone: a.phone, recovery: "0000000000", pin: "739104" }, "ip-r")).toEqual({ ok: false, error: "wrong" });
    const r = await resetPin(db, { phone: a.phone, recovery: a.recovery, pin: "739104" }, "ip-r");
    expect(r.ok).toBe(true);
    expect(await shopFor(db, a.token)).toBeNull();
    expect((await signIn(db, { phone: a.phone, pin: "739104" }, "ip-r")).ok).toBe(true);
  });
  it("ends a session on sign out and when it is old", async () => {
    const a = await shop(), b = await shop();
    await signOut(db, a.token);
    expect(await shopFor(db, a.token)).toBeNull();
    await db.query("UPDATE sessions SET expires_at = now() - interval '1 minute' WHERE shop_id = $1", [b.shop.id]);
    expect(await shopFor(db, b.token)).toBeNull();
    expect(await shopFor(db, "made-up")).toBeNull();
  });
  it("checks a UPI ID", async () => {
    const a = await shop();
    expect(await setUpi(db, a.shop, "not-a-upi")).toEqual({ ok: false, error: "upi" });
    expect((await setUpi(db, a.shop, "9876543210@ybl")).ok).toBe(true);
  });
  it("deletes everything only with the right PIN", async () => {
    const a = await shop();
    await push(a.shop.id, { skus: [item], customers: [{ id: "c1", name: "Ravi", aliases: [], lang: "hi" }], txns: [sale("t1", { customerId: "c1" })] });
    expect((await deleteAccount(db, a.shop, "000001", "ip-d")).ok).toBe(false);
    expect((await deleteAccount(db, a.shop, "482913", "ip-d")).ok).toBe(true);
    for (const t of ["items", "customers", "entries", "entry_lines"]) expect(await count(t, a.shop.id)).toBe(0);
    expect(await shopFor(db, a.token)).toBeNull();
  });
});

describe("the online copy", () => {
  it("gives back exactly what was sent", async () => {
    const a = await shop();
    const rows = { skus: [item], batches: [{ id: "b1", skuId: "i1", txnId: "t1", qtyIn: 5000, cost: null, discount: null, expiry: null, at: 5 }], txns: [sale("t1", { heard: "ek kilo cheeni" })] };
    const got = await push(a.shop.id, rows);
    expect(canonical(got.rows.skus)).toBe(canonical(rows.skus));
    expect(canonical(got.rows.txns)).toBe(canonical(rows.txns));
    expect(got.rows.batches[0]).toMatchObject({ cost: null, discount: null, expiry: null });
  });
  it("never changes or doubles an entry that is already written", async () => {
    const a = await shop();
    await push(a.shop.id, { skus: [item], txns: [sale("t1")] });
    const mine = await push(a.shop.id, {}), again = await push(a.shop.id, { txns: [sale("t1", { total: 1, cash: 1 })] }, mine.upto);
    expect(again.rows.txns).toEqual([]);
    const all = await push(a.shop.id, {});
    expect(all.rows.txns[0].total).toBe(4500);
    expect(await count("entry_lines", a.shop.id)).toBe(1);
  });
  it("takes the last change for a customer", async () => {
    const a = await shop(), c = { id: "c1", name: "Ravi", aliases: [], lang: "hi" };
    await push(a.shop.id, { customers: [c] });
    await push(a.shop.id, { customers: [{ ...c, phone: "9811111111" }] });
    expect((await push(a.shop.id, {})).rows.customers[0].phone).toBe("9811111111");
  });
  it("never shows one shop to another", async () => {
    const a = await shop(), b = await shop();
    await push(a.shop.id, { skus: [item], txns: [sale("same-id")] });
    expect((await push(b.shop.id, {})).rows.txns).toEqual([]);
    await push(b.shop.id, { skus: [{ ...item, price: 1 }] });
    expect((await push(a.shop.id, {})).rows.skus[0].price).toBe(4500);
  });
  it("writes nothing when an entry points to a customer that does not exist", async () => {
    const a = await shop();
    await expect(push(a.shop.id, { skus: [item], txns: [sale("t1", { customerId: "nobody" })] })).rejects.toThrow();
    expect(await count("entries", a.shop.id)).toBe(0);
    expect(await count("items", a.shop.id)).toBe(0);
  });
  it("refuses bad or oversized uploads", async () => {
    expect(Push.safeParse({ since: 0, rows: { skus: [{ ...item, price: -5 }] } }).success).toBe(false);
    expect(Push.safeParse({ since: 0, rows: { txns: [sale("t", { total: 1.5 })] } }).success).toBe(false);
    expect(Push.safeParse({ since: 0, rows: { skus: Array(MAX_ROWS + 1).fill(item) } }).success).toBe(false);
  });
  it("sends a large khata in pages", async () => {
    const a = await shop(), many = (from: number) => Array.from({ length: MAX_ROWS }, (_, i) => ({ id: `c${from + i}`, name: "N", aliases: [], lang: "hi" }));
    for (let k = 0; k < 3; k++) await push(a.shop.id, { customers: many(k * MAX_ROWS) }, Number.MAX_SAFE_INTEGER);
    const first = await push(a.shop.id, {});
    expect(first.more).toBe(true);
    expect(first.rows.customers.length).toBeLessThanOrEqual(PAGE);
    const rest = await push(a.shop.id, {}, first.upto);
    expect(rest.more).toBe(false);
    expect(first.rows.customers.length + rest.rows.customers.length).toBe(3 * MAX_ROWS);
  }, 60_000);
});

/** The phone's copy logic, talking straight to the database instead of over the network. */
const link = (s: Shop): Send => async (body) => ({ status: 200, data: { ...(await sync(db, s.id, Push.parse(JSON.parse(JSON.stringify(body))))), shop: s as ShopInfo } as unknown as Answer });
const offline: Send = async () => { throw new Error("no network"); };
const speak = async (text: string) => approve(buildDraft(readBasic(text), text, await loadBooks(), "voice")!, "owner");

describe("phone and account together", () => {
  beforeEach(async () => { await forgetShop(); });
  async function ownShop() {
    await phone.skus.add({ id: "i1", code: "C1", hi: "चीनी", en: "Sugar", aliases: ["cheeni"], unit: "g", price: 4500, category: "staples" });
    await patchSettings({ onboarded: true, demo: false });
  }
  it("uploads the khata, then a new phone gets the same balances", async () => {
    const a = await shop();
    await ownShop(); await speak("Ravi ko 2 kilo cheeni udhaar");
    expect(await hasOwnData(a.shop.id)).toBe(true);
    expect(await attach(a.shop, "keep", link(a.shop))).toBe("ok");
    const before = await loadBooks(), ravi = before.customers[0];
    expect(await pending()).toEqual([]);
    await forgetShop();
    expect((await loadBooks()).txns).toEqual([]);
    expect(await attach(a.shop, "replace", link(a.shop))).toBe("ok");
    const after = await loadBooks();
    expect(balanceOf(ravi.id, after.txns)).toBe(9000);
    expect(canonical(after.txns)).toBe(canonical(before.txns));
  });
  it("keeps entries made without network and sends them later, undo included", async () => {
    const a = await shop();
    await ownShop(); await attach(a.shop, "keep", link(a.shop));
    const t = await speak("1 kilo cheeni cash");
    await undo(t.id, "owner");
    expect(await syncNow(offline)).toBe("offline");
    expect((await pending()).length).toBe(2);
    expect(await syncNow(link(a.shop))).toBe("ok");
    expect(await count("entries", a.shop.id)).toBe(2);
  });
  it("does not carry one shop's khata into another account", async () => {
    const a = await shop(), b = await shop("Second");
    await ownShop(); await speak("1 kilo cheeni cash"); await attach(a.shop, "keep", link(a.shop));
    await attach(b.shop, "replace", link(b.shop));
    expect((await loadBooks()).txns).toEqual([]);
    expect(await count("entries", b.shop.id)).toBe(0);
    expect(await count("entries", a.shop.id)).toBe(1);
  });
  it("marks the sign-in as expired and keeps the data", async () => {
    const a = await shop();
    await ownShop(); await attach(a.shop, "keep", link(a.shop)); await speak("1 kilo cheeni cash");
    expect(await syncNow(async () => ({ status: 401 }))).toBe("signedOut");
    expect((await phone.settings.get("main"))?.account?.expired).toBe(true);
    expect((await loadBooks()).txns.length).toBe(1);
  });
  it("carries the whole sample shop", async () => {
    const a = await shop();
    await seedDemo(); await patchSettings({ onboarded: true, demo: true });
    const before = await loadBooks();
    expect(await remoteRev(link(a.shop))).toBe(0);
    expect(await attach(a.shop, "keep", link(a.shop))).toBe("ok");
    await forgetShop();
    await attach(a.shop, "replace", link(a.shop));
    const after = await loadBooks();
    expect(after.txns.length).toBe(before.txns.length);
    expect(after.batches.length).toBe(before.batches.length);
    for (const c of before.customers) expect(balanceOf(c.id, after.txns)).toBe(balanceOf(c.id, before.txns));
    expect((await phone.settings.get("main"))?.demo).toBe(true);
  }, 60_000);
});

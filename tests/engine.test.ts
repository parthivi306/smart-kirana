import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { approve, loadBooks, makeBackup, restoreBackup, undo } from "@/lib/ledger";
import { seedDemo } from "@/lib/seed";
import { balanceOf, buildDraft, cashFlow, dailySales, orderList, supplierBalance, topItems, evaluate, expiryAlerts, fefo, lowStock, remaining, stockOf, suggestDiscount, summarise, threeTasks, withPayment, emptyDraft } from "@/lib/engine";
import { addDays, amountFor, dayKey, fmt, qtyFor, toBase } from "@/lib/money";
import { matchName } from "@/lib/match";
import { readBasic } from "@/server/reader";
import { joinHeard } from "@/lib/voice";
import type { Batch } from "@/lib/types";

const today = dayKey(Date.now());
const say = async (text: string) => { const b = await loadBooks(); return { b, d: buildDraft(readBasic(text), text, b, "voice")! }; };
const good = async (id: string) => { const b = await loadBooks(); return stockOf(id, b.batches, remaining(b.batches, b.txns), today).good; };
beforeEach(seedDemo);

describe("money and units", () => {
  it("formats Indian rupees", () => { expect(fmt(12345600)).toBe("₹1,23,456"); expect(fmt(1050)).toBe("₹10.50"); expect(fmt(-500)).toBe("-₹5"); });
  it("converts rupees to grams at the shop price", () => { expect(qtyFor(5000, 4500, "g")).toBe(1111); expect(amountFor(4500, 250, "g")).toBe(1125); });
  it("asks instead of rounding pieces", () => { expect(qtyFor(5000, 1400, "pc")).toBeNull(); expect(qtyFor(2800, 1400, "pc")).toBe(2); });
  it("does not convert litres to grams", () => { expect(toBase(1, "l", "g")).toBeNull(); expect(toBase(1.5, "kg", "g")).toBe(1500); expect(toBase(2, "dozen", "pc")).toBe(24); });
  it("crosses month ends", () => expect(addDays("2026-12-25", 15)).toBe("2027-01-09"));
});

describe("FEFO, expiry, discount", () => {
  const b = (id: string, expiry: string | null): Batch => ({ id, skuId: "x", txnId: "t", qtyIn: 5, cost: 100, discount: null, expiry, at: 1 });
  const bs = [b("late", addDays(today, 30)), b("old", addDays(today, -1)), b("soon", addDays(today, 2)), b("never", "none")];
  const left = new Map(bs.map((x) => [x.id, 5]));
  it("sells the earliest expiry first and never expired stock", () => {
    const f = fefo(bs, left, 12, today);
    expect(f.allocs.map((a) => [a.batchId, a.qty])).toEqual([["soon", 5], ["late", 5], ["never", 2]]);
    expect(fefo(bs, left, 20, today).short).toBe(5);
  });
  it("still sells on the expiry day itself", () => expect(fefo([b("t", today)], new Map([["t", 5]]), 1, today).short).toBe(0));
  it("never discounts below cost", () => {
    expect(suggestDiscount(10000, 9050)).toBe(9100); expect(suggestDiscount(10000, 5000)).toBe(8000);
    expect(suggestDiscount(10000, null)).toBeNull(); expect(suggestDiscount(10000, 10000)).toBeNull();
  });
});

describe("voice to ledger", () => {
  it("records the example sentence as udhaar", async () => {
    const { b, d } = await say("Sharma ji ke naam pe 2 kilo aata aur ek Fortune tel likh do");
    const e = evaluate(d, b);
    expect(e.problems).toEqual([]);
    expect(e.total).toBe(8000 + 15500);
    const before = balanceOf("c0", b.txns), stock = await good("AT01");
    await approve(d, "owner"); await approve(d, "owner"); // double tap
    const after = await loadBooks();
    expect(balanceOf("c0", after.txns) - before).toBe(23500);
    expect(stock - (await good("AT01"))).toBe(2000);
  });
  it("reads the same sentence in Devanagari", async () => {
    const { b, d } = await say("शर्मा जी के नाम पे 2 किलो आटा और एक फॉर्च्यून तेल लिख दो");
    expect(evaluate(d, b)).toMatchObject({ ok: true, total: 23500 });
  });
  it("50 rupaye ki cheeni", async () => {
    const { b, d } = await say("50 rupaye ki cheeni cash");
    const e = evaluate(d, b);
    expect(e.ok).toBe(true); expect(e.lines[0].qty).toBe(1111); expect(e.total).toBe(5000);
  });
  it("splits payment and flags a mismatch", async () => {
    const { b, d } = await say("Ramesh ko 450 ka saman, 200 cash, 150 UPI, baaki udhaar");
    expect(evaluate(d, b)).toMatchObject({ ok: true, pay: { cash: 20000, upi: 15000, udhaar: 10000 } });
    expect(evaluate({ ...d, rest: null }, b).problems).toContain("mismatch");
  });
  it("asks which oil, how it was paid, and who owes", async () => {
    const { b, d } = await say("ek tel");
    expect(d.lines[0].candidates.sort()).toEqual(["TF01", "TS01"]);
    expect(evaluate(d, b).problems).toEqual(expect.arrayContaining(["pickItem", "pay"]));
    expect(evaluate(withPayment({ ...d, lines: [{ ...d.lines[0], skuId: "TF01" }] }, "udhaar"), b).problems).toEqual(["customer"]);
  });
  it("blocks expired stock but allows selling beyond recorded stock", async () => {
    const { b, d } = await say("10 bread cash"); // 8 good, 3 expired
    expect(evaluate(d, b).problems).toEqual(["expired"]);
    const oil = await say("7 fortune tel cash"); // 5 recorded
    expect(evaluate(oil.d, oil.b)).toMatchObject({ ok: true, lines: [{ short: 2 }] });
  });
  it("undo adds a reversal and restores stock and balance", async () => {
    const { b, d } = await say("Ramesh ke naam pe 2 kilo cheeni");
    const s0 = await good("CH01"), bal = balanceOf("c1", b.txns), n = b.txns.length;
    const t = await approve(d, "helper");
    await expect(undo(t.id, "helper")).rejects.toThrow("ownerOnly");
    await undo(t.id, "owner"); await undo(t.id, "owner");
    const after = await loadBooks();
    expect(after.txns.length).toBe(n + 2);
    expect(await good("CH01")).toBe(s0); expect(balanceOf("c1", after.txns)).toBe(bal);
  });
  it("uses the price at the time of speaking for offline entries", async () => {
    const { b, d } = await say("1 kilo cheeni cash");
    expect(evaluate({ ...d, prices: { CH01: 4200 } }, b).total).toBe(4200);
  });
  it("receives stock with cost and creates new items only with a price", async () => {
    const { b, d } = await say("10 packet Maggi 120 rupaye aaya");
    expect(d.kind).toBe("stock"); expect(d.lines[0].cost).toBe(1200);
    const s0 = await good("MG01"); await approve(d, "owner"); expect((await good("MG01")) - s0).toBe(10);
    const nw = { ...d, id: "n1", lines: [{ ...d.lines[0], skuId: undefined, spoken: "Oreo", isNew: true, newPrice: null }] };
    expect(evaluate(nw, b).problems).toEqual(["price"]);
  });
});

describe("write-off, margin, khata", () => {
  it("books expired stock as loss at cost", async () => {
    const d = { ...emptyDraft("loss", "tap"), reason: "expired" as const, batchId: "b-BR01-0", lines: [{ key: "a", spoken: "", skuId: "BR01", candidates: [], qty: 3, amount: null }] };
    const before = summarise(await loadBooks(), today, today);
    await approve(d, "owner");
    const after = summarise(await loadBooks(), today, today);
    expect(after.byReason.expired - before.byReason.expired).toBe(11700);
    expect(before.margin - after.margin).toBe(11700);
  });
  it("writes off bad debt and clears the balance", async () => {
    const amt = balanceOf("c3", (await loadBooks()).txns);
    await approve({ ...emptyDraft("badDebt", "tap"), customerId: "c3", total: amt }, "owner");
    expect(balanceOf("c3", (await loadBooks()).txns)).toBe(0);
  });
  it("leaves unknown-cost sales out of the margin and says so", async () => {
    const { d } = await say("500 ka saman cash");
    const before = summarise(await loadBooks(), today, today); await approve(d, "owner");
    const after = summarise(await loadBooks(), today, today);
    expect(after.sales - before.sales).toBe(50000); expect(after.margin).toBe(before.margin);
    expect(after.unknownCostSales - before.unknownCostSales).toBe(50000);
  });
  it("demo shop has the advertised balances, alerts and tasks", async () => {
    const b = await loadBooks();
    expect(b.skus.length).toBe(40); expect(balanceOf("c0", b.txns)).toBe(124000);
    expect(expiryAlerts(b, today)[0].days).toBe(-1);
    expect(lowStock(b, Date.now()).map((l) => l.sku.id)).toContain("TF01");
    expect(threeTasks(b, Date.now()).map((t) => t.kind)).toEqual(["collect", "expiry", "reorder"]);
  });
  it("backup and restore round-trips, and rejects other files", async () => {
    const f = await makeBackup(); const b = await loadBooks();
    await db.txns.clear(); await restoreBackup(f);
    expect((await loadBooks()).txns.length).toBe(b.txns.length);
    await expect(restoreBackup(new Blob(["{}"]))).rejects.toThrow("notBackup");
  });
});

describe("second round", () => {
  it("matches an item with extra words around it, and offers guesses", async () => {
    const { b, d } = await say("1 kg Basmati rice and 50 Tata Salt add in the list");
    expect(d.lines.map((l) => l.skuId)).toEqual(["BC01", "NM01"]);
    expect(evaluate(d, b).problems).toEqual(["pay"]);
    const { d: g } = await say("2 amul lassi peela cash"); expect(g.lines[0].skuId).toBeUndefined(); expect(g.lines[0].candidates).toContain("GH01");
  });
  it("sells an item that is not in the list, once it has a price", async () => {
    const { b, d } = await say("3 rasgulla cash");
    expect(evaluate(d, b).problems).toContain("pickItem");
    const n = { ...d, lines: [{ ...d.lines[0], isNew: true, newUnit: "pc" as const }] };
    expect(evaluate(n, b).problems).toEqual(["price"]);
    const ok = { ...n, lines: [{ ...n.lines[0], newPrice: 1500 }] };
    const t = await approve(ok, "owner"); expect(t.total).toBe(4500);
    expect((await loadBooks()).skus.find((s) => s.id === t.lines[0].skuId)).toMatchObject({ hi: "rasgulla", price: 1500 });
  });
  it("shop expenses reduce what he keeps", async () => {
    const before = summarise(await loadBooks(), today, today), { b, d } = await say("bijli ka bill 850 rupaye cash");
    expect(evaluate(d, b).ok).toBe(true); await approve(d, "owner");
    const after = summarise(await loadBooks(), today, today);
    expect(before.margin - after.margin).toBe(85000); expect(after.sales).toBe(before.sales);
  });
  it("tracks what we owe a wholesaler", async () => {
    const { b, d } = await say("10 packet Maggi 120 rupaye aaya");
    expect(supplierBalance("w2", b.txns)).toBe(390000);
    expect(evaluate({ ...d, rest: "udhaar" }, b).problems).toEqual(["supplier"]);
    await approve({ ...d, rest: "udhaar", supplierId: "w2" }, "owner");
    expect(supplierBalance("w2", (await loadBooks()).txns)).toBe(402000);
    await approve({ ...emptyDraft("supplierPay", "tap"), supplierId: "w2", total: 402000, rest: "cash" }, "owner");
    const x = await loadBooks(); expect(supplierBalance("w2", x.txns)).toBe(0);
    expect(cashFlow(x.txns, today).suppliers).toBe(402000);
    expect(summarise(x, today, today).udhaar).toBe(summarise(b, today, today).udhaar);
  });
  it("cash box, order list, chart and best sellers", async () => {
    const f0 = cashFlow((await loadBooks()).txns, today); await approve((await say("500 ka saman cash")).d, "owner");
    const b = await loadBooks(); expect(cashFlow(b.txns, today).net - f0.net).toBe(50000);
    const o = orderList(b, Date.now()); expect(o.length).toBeGreaterThan(3); expect(o.every((l) => l.order > 0)).toBe(true);
    const c = dailySales(b, Date.now()); expect(c.length).toBe(14); expect(c.at(-1)!.total).toBe(summarise(b, today, today).sales);
    const top = topItems(b, addDays(today, -6), today); expect(top.length).toBe(5); expect(top[0].amount).toBeGreaterThanOrEqual(top[1].amount);
  });
});

it("matches names by sound", () => {
  const l = [{ id: "a", n: ["Cheeni", "चीनी"] }, { id: "b", n: ["Chana dal"] }];
  expect(matchName("chini", l, (x) => x.n)).toEqual(["a"]); expect(matchName("rocket", l, (x) => x.n)).toEqual([]);
});

describe("speech pieces", () => {
  it("Android repeats are not written twice", () => expect(joinHeard(["do", "do kilo", "do kilo aata"], true)).toBe("do kilo aata"));
  it("separate pieces are all kept", () => { expect(joinHeard(["do kilo aata", " ek tel"], true)).toBe("do kilo aata ek tel"); expect(joinHeard(["ek", " ek tel"], false)).toBe("ek ek tel"); });
});

describe("naming a customer", () => {
  const who = (s: string) => readBasic(s).customer;
  it("understands several ways of saying whose it is", () => {
    for (const s of ["maggie packet 1 for abhinav", "add one maggi to abhinav's account", "abhinav took 2 kg sugar", "abhinav ke liye do maggi"]) expect(who(s), s).toBe("abhinav");
    expect(who("मैगी का एक पैकेट अभिनव के लिए")).toBe("अभिनव");
  });
  it("maggie is the same as Maggi", () => expect(matchName("maggie", [{ id: "1" }], () => ["Maggi"])).toEqual(["1"]));
});
describe("a known customer's name without 'ko' or 'for'", () => {
  it("is still picked up", async () => {
    await seedDemo(); await db.customers.add({ id: "abh", name: "Abhinav", aliases: [], lang: "hi" });
    const books = await loadBooks(), s = "Abhinav 2 maggi";
    expect(buildDraft(readBasic(s), s, books, "voice")?.customerId).toBe("abh");
    expect(buildDraft(readBasic("2 maggi"), "2 maggi", books, "voice")?.customerId).toBeUndefined();
  });
});

describe("two phones selling before they sync", () => {
  const lot = (id: string, qtyIn: number, expiry: string | null) => ({ id, skuId: "s", txnId: "in-" + id, qtyIn, cost: null, discount: null, expiry, at: 0 });
  const entry = (id: string, type: "stockIn" | "sale", allocs: { batchId: string; qty: number; cost: null }[] = []) => ({ id, type, at: 0, recordedAt: 0, total: 0, cash: 0, upi: 0, udhaar: 0, actor: "owner" as const, source: "tap" as const, lines: allocs.length ? [{ skuId: "s", qty: 0, amount: 0, allocs, short: 0 }] : [] });
  const lots = [lot("a", 5, "2030-01-01"), lot("b", 10, "none")];
  const came = [entry("in-a", "stockIn"), entry("in-b", "stockIn")];
  const sell = (id: string) => entry(id, "sale", [{ batchId: "a", qty: 4, cost: null }]);
  it("keeps the total true when both took from the same lot", () => {
    const left = remaining(lots, [...came, sell("phone1"), sell("phone2")]);
    expect(left.get("a")).toBe(0);
    expect(left.get("b")).toBe(7);
  });
  it("never goes below nothing", () => {
    const left = remaining([lots[0]], [came[0], sell("phone1"), sell("phone2")]);
    expect(left.get("a")).toBe(0);
  });
});

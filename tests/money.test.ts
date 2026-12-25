import "fake-indexeddb/auto";
import { beforeAll, describe, expect, it } from "vitest";
import { apr, emi, MIN_DAYS, offers, profile, score, statement } from "@/lib/loan";
import { upiLink, validUpi } from "@/lib/upi";
import { loadBooks } from "@/lib/ledger";
import { seedDemo } from "@/lib/seed";
import { readBasic } from "@/server/reader";
import type { Books } from "@/lib/engine";
import type { Txn } from "@/lib/types";

const NOW = new Date(2026, 11, 25, 18).getTime(), empty: Books = { skus: [], batches: [], txns: [], customers: [] };
const sales = (days: number, each = 500_000): Txn[] => Array.from({ length: days }, (_, i) => ({ id: "s" + i, type: "sale", at: NOW - i * 86_400_000, recordedAt: 1, total: each, cash: each / 2, upi: each / 2, udhaar: 0, actor: "owner", source: "tap", lines: [] }));

describe("loan readiness", () => {
  it("offers nothing without records", () => {
    const s = score(profile(empty, NOW));
    expect(s).toMatchObject({ eligible: false, limit: 0 });
    expect(offers(s.limit)).toEqual([]);
  });
  it("needs enough days of records", () => {
    expect(score(profile({ ...empty, txns: sales(MIN_DAYS - 1) }, NOW)).eligible).toBe(false);
    expect(score(profile({ ...empty, txns: sales(MIN_DAYS) }, NOW)).eligible).toBe(true);
  });
  it("works out a limit in whole thousands, capped", () => {
    const p = profile({ ...empty, txns: sales(30) }, NOW), s = score(p);
    expect(p.monthlySales).toBe(15_000_000);
    expect(p.digitalPct).toBe(50);
    expect(s.total).toBe(10 + 20 + 20 + 20);
    expect(s.limit).toBe(5_200_000);
    expect(score(profile({ ...empty, txns: sales(90, 100_000_000) }, NOW)).limit).toBe(20_000_000);
  });
  it("gives no limit for very small sales", () => expect(score(profile({ ...empty, txns: sales(30, 1000) }, NOW)).limit).toBe(0));
  it("ignores entries that were cancelled", () => {
    const txns = sales(30);
    txns.push({ ...txns[0], id: "r", type: "reversal", reversesId: "s0" });
    expect(profile({ ...empty, txns }, NOW).saleDays).toBe(29);
  });
  it("calculates instalments and the true yearly cost", () => {
    expect(emi(10_000_000, 12, 12)).toBe(888_488);
    expect(emi(1_200_000, 0, 12)).toBe(100_000);
    expect(apr(10_000_000, 0, emi(10_000_000, 18, 6), 6)).toBeCloseTo(18, 0);
    expect(apr(10_000_000, 200_000, emi(10_000_000, 18, 6), 6)).toBeGreaterThan(24);
  });
  it("lists every sample offer, cheapest first, and the total includes the fee", () => {
    const o = offers(5_000_000);
    expect(o).toHaveLength(3);
    expect(o.map((x) => x.apr)).toEqual([...o.map((x) => x.apr)].sort((a, b) => a - b));
    for (const x of o) { expect(x.total).toBe(x.emi * x.months + x.fee); expect(x.lender).toMatch(/^Demo /); }
  });
});
describe("business statement", () => {
  let books: Books;
  beforeAll(async () => { await seedDemo(); books = await loadBooks(); });
  it("says it is self-reported and leaves customers out", () => {
    const html = statement(books, "My <script>alert(1)</script> Shop", Date.now());
    expect(html).toContain("Self-reported");
    expect(html).not.toContain("<script>");
    for (const c of books.customers) expect(html).not.toContain(c.name);
  });
});
describe("UPI link", () => {
  it("carries the amount in rupees", () => expect(upiLink("9876543210@ybl", "Sharma & Sons", 12550)).toBe("upi://pay?pa=9876543210@ybl&pn=Sharma%20%26%20Sons&cu=INR&am=125.50"));
  it("leaves the amount out when there is none", () => expect(upiLink("shop@okaxis", "A", 0)).not.toContain("am="));
  it.each(["", "abc", "@ybl", "a@b", "x@ybl&am=1", "a b@ybl", "shop@ybl?x=1"])("refuses %j", (id) => { expect(validUpi(id)).toBe(false); expect(upiLink(id, "A", 100)).toBeNull(); });
});
describe("odd input never breaks the reader", () => {
  const odd = ["", " ", ".,,,", "!!!", "0", "-5 kilo cheeni", "999999999999 rupaye", "do do do do", "🙂🙂", "a".repeat(1000), "ko ne ka ki", "sau hazaar", "1/2 kilo", "' OR 1=1 --", "<b>2 maggi</b>", "2..5 kg", "ek ek ek ek ek ek ek ek"];
  it.each(odd)("%j", (s) => {
    const x = readBasic(s);
    expect(["sale", "stock", "payment", "loss", "expense", "question", "unclear"]).toContain(x.intent);
    for (const i of x.items) expect(Number.isFinite(i.qty ?? 0)).toBe(true);
    expect(Number.isFinite(x.total ?? 0)).toBe(true);
  });
  it("survives random words", () => {
    const bag = ["do", "kilo", "cheeni", "ko", "ne", "udhaar", "cash", "500", "rupaye", "baaki", "aur", "naam", "diye", "kitna", "dedh", "paav", "sau", "total", "for", "से", "का"];
    let r = 3; const rnd = () => (r = (r * 48271) % 2147483647);
    for (let n = 0; n < 2000; n++) {
      const s = Array.from({ length: 1 + (rnd() % 8) }, () => bag[rnd() % bag.length]).join(" ");
      expect(() => readBasic(s), s).not.toThrow();
    }
  });
});

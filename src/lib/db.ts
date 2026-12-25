import Dexie, { type Table } from "dexie";
import type { Batch, Clip, Closing, Customer, Distributor, LoanRequest, OutboxItem, Referral, Settings, Sku, Txn } from "./types";
class ShopDB extends Dexie {
  skus!: Table<Sku, string>; batches!: Table<Batch, string>; txns!: Table<Txn, string>; customers!: Table<Customer, string>;
  distributors!: Table<Distributor, string>; clips!: Table<Clip, string>; outbox!: Table<OutboxItem, string>;
  referrals!: Table<Referral, string>; settings!: Table<Settings, string>; closings!: Table<Closing, string>;
  loans!: Table<LoanRequest, string>;
  /** what the online copy already has, row by row */
  sync!: Table<{ key: string; h: string }, string>;
  constructor() {
    super("smart-kirana");
    this.version(1).stores({
      skus: "id", batches: "id, skuId", txns: "id, at, customerId", customers: "id", distributors: "id",
      clips: "id, at", outbox: "id, at", referrals: "id, at", settings: "id",
    });
    this.version(2).stores({ closings: "id, at, day" });
    this.version(3).stores({ loans: "id, at", sync: "key" });
  }
}
export const db = new ShopDB();
export const DEFAULTS: Settings = { id: "main", lang: "hi", onboarded: false, plan: "free", demo: true, voiceOn: true };
export async function patchSettings(p: Partial<Settings>) {
  await db.transaction("rw", db.settings, async () => db.settings.put({ ...DEFAULTS, ...(await db.settings.get("main")), ...p }));
}

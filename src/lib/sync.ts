/**
 * Keeps the online copy up to date and fetches what is new. The phone stays the working copy,
 * so everything works without network; this only runs when he is signed in.
 */
import { db, DEFAULTS, patchSettings } from "./db";
import type { Settings } from "./types";

export const SYNCED = ["skus", "customers", "distributors", "txns", "batches", "closings", "loans"] as const;
type Name = (typeof SYNCED)[number];
type Row = { id: string };
export interface ShopInfo { id: string; name: string; phone: string; upiId: string | null }
export interface Answer { rev: number; upto: number; more: boolean; rows: Partial<Record<Name, Row[]>>; shop: ShopInfo }
export type Send = (body: { since: number; rows: Partial<Record<Name, Row[]>> }) => Promise<{ status: number; data?: Answer }>;

const CHUNK = 500;
const settings = async (): Promise<Settings> => ({ ...DEFAULTS, ...(await db.settings.get("main")) });
const table = (n: Name) => db.table<Row, string>(n);
const everything = () => [...SYNCED.map(table), db.sync, db.settings, db.clips, db.outbox, db.referrals];

/** Same content, same string: key order and missing-or-empty values do not matter. */
export function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonical).join(",")}]`;
  if (v && typeof v === "object") return `{${Object.keys(v).sort().filter((k) => (v as Record<string, unknown>)[k] != null).map((k) => `${JSON.stringify(k)}:${canonical((v as Record<string, unknown>)[k])}`).join(",")}}`;
  return JSON.stringify(v ?? null);
}

/** Rows that the online copy does not have yet, in the order they must be written. */
export async function pending(): Promise<{ name: Name; row: Row; key: string; h: string }[]> {
  const known = new Map((await db.sync.toArray()).map((x) => [x.key, x.h])), out = [];
  for (const name of SYNCED) for (const row of await table(name).toArray()) {
    const key = `${name}:${row.id}`, h = canonical(row);
    if (known.get(key) !== h) out.push({ name, row, key, h });
  }
  return out;
}

export const post: Send = async (body) => {
  const r = await fetch("/api/sync", { method: "POST", headers: { "content-type": "application/json", "x-sk": "1" }, body: JSON.stringify(body) });
  return { status: r.status, data: r.ok ? await r.json() : undefined };
};

export type SyncState = "ok" | "guest" | "signedOut" | "offline" | "error";
async function run(send: Send): Promise<SyncState> {
  for (let round = 0; round < 200; round++) {
    const s = await settings();
    if (!s.account) return "guest";
    const changes = (await pending()).slice(0, CHUNK), rows: Partial<Record<Name, Row[]>> = {};
    for (const c of changes) (rows[c.name] ??= []).push(c.row);
    let res: Awaited<ReturnType<Send>>;
    try { res = await send({ since: s.cursor ?? 0, rows }); } catch { return "offline"; }
    if (res.status === 401) { await patchSettings({ account: { ...s.account, expired: true } }); return "signedOut"; }
    if (!res.data) { await patchSettings({ syncError: true }); return "error"; }
    const a = res.data;
    await db.transaction("rw", everything(), async () => {
      // He may have signed out or switched shops while we were waiting.
      const now = await settings();
      if (now.account?.shopId !== a.shop.id) return;
      for (const c of changes) await db.sync.put({ key: c.key, h: c.h });
      for (const name of SYNCED) for (const row of a.rows[name] ?? []) {
        const key = `${name}:${row.id}`, local = await table(name).get(row.id), known = (await db.sync.get(key))?.h, h = canonical(row);
        // A change made here and not uploaded yet is not overwritten.
        if (local && canonical(local) !== known && canonical(local) !== h) continue;
        if (!local || canonical(local) !== h) await table(name).put(row);
        if (known !== h) await db.sync.put({ key, h });
      }
      await patchSettings({ cursor: a.upto, lastSync: Date.now(), syncError: false, shopName: a.shop.name, upiId: a.shop.upiId ?? now.upiId, account: { shopId: a.shop.id, phone: a.shop.phone } });
    });
    if ((await settings()).account?.shopId !== a.shop.id) return "guest";
    if (!a.more && !(await pending()).length) return "ok";
  }
  return "error";
}

let running: Promise<SyncState> | null = null;
export function syncNow(send: Send = post): Promise<SyncState> {
  const work = () => run(send);
  // Two tabs of the app must not copy at the same time.
  const locked = typeof navigator !== "undefined" && navigator.locks ? () => navigator.locks.request("kirana-sync", work) as unknown as Promise<SyncState> : work;
  return (running ??= locked().finally(() => (running = null)));
}

async function wipe() {
  for (const t of everything()) if (t.name !== "settings") await t.clear();
}
/** This phone holds a khata of its own that the given account does not have. */
export async function hasOwnData(shopId?: string): Promise<boolean> {
  const s = await settings();
  if (s.account?.shopId === shopId && shopId) return false;
  if (s.account) return (await pending()).length > 0;
  return !s.demo && (await db.txns.count()) > 0;
}

/**
 * Connects this phone to an account after sign-up or sign-in.
 *  "keep"    : what is on the phone goes into the account.
 *  "replace" : the phone is emptied and filled from the account.
 */
export async function attach(shop: ShopInfo, how: "keep" | "replace", send: Send = post): Promise<SyncState> {
  await db.transaction("rw", everything(), async () => {
    const s = await settings();
    if (s.account?.shopId !== shop.id) {
      if (how === "replace") await wipe(); else await db.sync.clear();
      // A screen-lock PIN belongs to whoever set it.
      await patchSettings({ cursor: 0, lastSync: undefined, syncError: false, onboarded: true, ...(how === "replace" ? { pin: undefined, helperPin: undefined, demo: false, plan: "free", upiId: undefined } : {}) });
    }
    await patchSettings({ account: { shopId: shop.id, phone: shop.phone }, shopName: shop.name, ...(shop.upiId ? { upiId: shop.upiId } : {}) });
  });
  const state = await syncNow(send);
  // Sample entries came down from the account: keep labelling the shop as a sample.
  if (how === "replace" && state === "ok") await patchSettings({ demo: (await db.txns.filter((x) => x.source === "demo").count()) > 0 });
  return state;
}
/** How many uploads the account has had. 0 = nothing saved online yet. */
export async function remoteRev(send: Send = post): Promise<number> {
  const r = await send({ since: Number.MAX_SAFE_INTEGER, rows: {} });
  if (!r.data) throw new Error("sync");
  return r.data.rev;
}

/** Leaves the phone clean, so the next person sees nothing of this shop. */
export async function forgetShop() {
  await db.transaction("rw", everything(), async () => {
    const s = await settings();
    await wipe();
    await db.settings.put({ ...DEFAULTS, lang: s.lang });
  });
}
/** The account was deleted: the khata stays on the phone, with no link to anything online. */
export async function detach() {
  await db.transaction("rw", [db.settings, db.sync], async () => {
    await db.sync.clear();
    await patchSettings({ account: undefined, cursor: 0, lastSync: undefined, syncError: false });
  });
}

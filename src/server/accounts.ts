/** Sign up, sign in, PIN reset and account deletion. Sign-in is a mobile number and a 6-digit PIN: no typing of letters. */
import { createHash, randomBytes, randomInt, randomUUID, scrypt, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import type { Db } from "./database";

export const SESSION_DAYS = 30;
const WINDOW_MIN = 15;
/** [in 15 minutes, in a day]. Many phones share one network address in India, so that limit is far looser. */
const LIMIT = { guesser: [5, 20], phone: [20, 60], address: [50, 200], signup: [10, 40] } as const;

const phone = z.string().regex(/^[6-9]\d{9}$/, "phone");
const EASY = new Set(["123456", "654321", "121212", "112233", "123123"]);
const newPin = z.string().regex(/^\d{6}$/, "pin").refine((p) => !/^(\d)\1{5}$/.test(p) && !EASY.has(p), "easyPin");
export const upiId = z.string().trim().max(80).regex(/^[\w.-]{2,}@[a-zA-Z]{2,}$/, "upi");
export const SignUp = z.object({ shop: z.string().trim().min(1).max(60), phone, pin: newPin });
export const SignIn = z.object({ phone, pin: z.string().regex(/^\d{6}$/, "pin") });
export const Reset = z.object({ phone, recovery: z.string().regex(/^\d{10}$/, "recovery"), pin: newPin });

export type AuthError = "phone" | "pin" | "easyPin" | "shop" | "recovery" | "upi" | "taken" | "wrong" | "locked" | "signedOut" | "badRequest";
export type Result<T> = ({ ok: true } & T) | { ok: false; error: AuthError };
export interface Shop { id: string; name: string; phone: string; upiId: string | null }

const derive = (secret: string, salt: Buffer) => new Promise<Buffer>((res, rej) => scrypt(secret, salt, 32, (e, k) => (e ? rej(e) : res(k))));
export async function hashSecret(secret: string): Promise<string> {
  const salt = randomBytes(16);
  return `${salt.toString("hex")}:${(await derive(secret, salt)).toString("hex")}`;
}
export async function sameSecret(secret: string, stored: string): Promise<boolean> {
  const [salt, key] = stored.split(":");
  return timingSafeEqual(await derive(secret, Buffer.from(salt, "hex")), Buffer.from(key, "hex"));
}
const tokenHash = (t: string) => createHash("sha256").update(t).digest("hex");
const firstError = (e: z.ZodError): AuthError => { const i = e.issues[0]; return i.path[0] === "shop" ? "shop" : (["phone", "pin", "easyPin", "recovery", "upi"].includes(i.message) ? (i.message as AuthError) : "badRequest"); };

async function startSession(db: Db, shopId: string): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  await db.query("DELETE FROM sessions WHERE expires_at < now()");
  await db.query(`INSERT INTO sessions (token_hash, shop_id, expires_at) VALUES ($1, $2, now() + interval '${SESSION_DAYS} days')`, [tokenHash(token), shopId]);
  return token;
}

/** Too many wrong tries for a number (or from one address) locks it for a while. Kept in the database, so restarting does not clear it. */
async function isLocked(db: Db, key: string, [soon, daily]: readonly [number, number]): Promise<boolean> {
  const [r] = await db.query<{ recent: string | number; day: string | number }>(
    `SELECT count(*) FILTER (WHERE at > now() - interval '${WINDOW_MIN} minutes') AS recent, count(*) AS day FROM login_failures WHERE key = $1 AND at > now() - interval '1 day'`, [key]);
  return Number(r.recent) >= soon || Number(r.day) >= daily;
}
/** Nothing older than a day counts towards a lock, so it is not kept. */
const failed = async (db: Db, key: string) => {
  await db.query("DELETE FROM login_failures WHERE at < now() - interval '1 day'");
  await db.query("INSERT INTO login_failures (key) VALUES ($1)", [key]);
};
const dummy = hashSecret("000000-nobody");

const makeCode = () => Array.from({ length: 10 }, () => randomInt(10)).join("");

export async function signUp(db: Db, input: unknown, ip = "local"): Promise<Result<{ shop: Shop; token: string; recovery: string }>> {
  const p = SignUp.safeParse(input);
  if (!p.success) return { ok: false, error: firstError(p.error) };
  const { shop: name, phone: num, pin } = p.data, id = randomUUID();
  if (await isLocked(db, `s:${ip}`, LIMIT.signup)) return { ok: false, error: "locked" };
  await failed(db, `s:${ip}`);
  // Shown once. It is the way back in if the PIN is forgotten, because we do not send SMS yet.
  const recovery = makeCode();
  const rows = await db.query<{ id: string }>("INSERT INTO shops (id, name, phone, pin_hash, recovery_hash) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (phone) DO NOTHING RETURNING id", [id, name, num, await hashSecret(pin), await hashSecret(recovery)]);
  if (!rows.length) return { ok: false, error: "taken" };
  return { ok: true, shop: { id, name, phone: num, upiId: null }, token: await startSession(db, id), recovery };
}

interface ShopRow { id: string; name: string; phone: string; upi_id: string | null; pin_hash: string; recovery_hash: string }
const toShop = (r: ShopRow): Shop => ({ id: r.id, name: r.name, phone: r.phone, upiId: r.upi_id });

async function check(db: Db, num: string, secret: string, column: "pin_hash" | "recovery_hash", ip: string): Promise<Result<{ row: ShopRow }>> {
  // One guesser is stopped after a few tries, without locking the owner out on his own phone.
  // The higher limit on the number alone stops guessing spread over many networks.
  const keys = [[`g:${num}:${ip}`, LIMIT.guesser], [`p:${num}`, LIMIT.phone], [`i:${ip}`, LIMIT.address]] as const;
  for (const [key, limit] of keys) if (await isLocked(db, key, limit)) return { ok: false, error: "locked" };
  const [row] = await db.query<ShopRow>("SELECT * FROM shops WHERE phone = $1", [num]);
  // Hash even when there is no such number, so the answer takes as long and gives nothing away.
  const good = await sameSecret(secret, row ? row[column] : await dummy);
  if (!row || !good) { for (const [key] of keys) await failed(db, key); return { ok: false, error: "wrong" }; }
  await db.query("DELETE FROM login_failures WHERE key = $1", [keys[0][0]]);
  return { ok: true, row };
}

export async function signIn(db: Db, input: unknown, ip: string): Promise<Result<{ shop: Shop; token: string }>> {
  const p = SignIn.safeParse(input);
  if (!p.success) return { ok: false, error: firstError(p.error) };
  const c = await check(db, p.data.phone, p.data.pin, "pin_hash", ip);
  return c.ok ? { ok: true, shop: toShop(c.row), token: await startSession(db, c.row.id) } : c;
}

export async function resetPin(db: Db, input: unknown, ip: string): Promise<Result<{ shop: Shop; token: string }>> {
  const p = Reset.safeParse(input);
  if (!p.success) return { ok: false, error: firstError(p.error) };
  const c = await check(db, p.data.phone, p.data.recovery, "recovery_hash", ip);
  if (!c.ok) return c;
  await db.query("UPDATE shops SET pin_hash = $2 WHERE id = $1", [c.row.id, await hashSecret(p.data.pin)]);
  await db.query("DELETE FROM sessions WHERE shop_id = $1", [c.row.id]);
  return { ok: true, shop: toShop(c.row), token: await startSession(db, c.row.id) };
}

export async function shopFor(db: Db, token: string | undefined): Promise<Shop | null> {
  if (!token) return null;
  const [r] = await db.query<ShopRow>("SELECT s.* FROM sessions x JOIN shops s ON s.id = x.shop_id WHERE x.token_hash = $1 AND x.expires_at > now()", [tokenHash(token)]);
  return r ? toShop(r) : null;
}
export async function signOut(db: Db, token: string | undefined) {
  if (token) await db.query("DELETE FROM sessions WHERE token_hash = $1", [tokenHash(token)]);
}
export async function setUpi(db: Db, shop: Shop, value: unknown): Promise<Result<object>> {
  const p = upiId.safeParse(value);
  if (!p.success) return { ok: false, error: "upi" };
  await db.query("UPDATE shops SET upi_id = $2 WHERE id = $1", [shop.id, p.data]);
  return { ok: true };
}
/** A fresh recovery code, shown once. Needs the PIN. */
export async function newRecovery(db: Db, shop: Shop, pin: unknown, ip: string): Promise<Result<{ recovery: string }>> {
  if (typeof pin !== "string" || !/^\d{6}$/.test(pin)) return { ok: false, error: "pin" };
  const c = await check(db, shop.phone, pin, "pin_hash", ip);
  if (!c.ok) return c;
  const recovery = makeCode();
  await db.query("UPDATE shops SET recovery_hash = $2 WHERE id = $1", [shop.id, await hashSecret(recovery)]);
  return { ok: true, recovery };
}
/** Removes the shop and every row that belongs to it. Needs the PIN again. */
export async function deleteAccount(db: Db, shop: Shop, pin: unknown, ip: string): Promise<Result<object>> {
  const p = SignIn.safeParse({ phone: shop.phone, pin });
  if (!p.success) return { ok: false, error: "pin" };
  const c = await check(db, shop.phone, p.data.pin, "pin_hash", ip);
  if (!c.ok) return c;
  await db.query("DELETE FROM shops WHERE id = $1", [shop.id]);
  return { ok: true };
}

import { z } from "zod";
import { deleteAccount, newRecovery, resetPin, setUpi, shopFor, signIn, signOut, signUp } from "@/server/accounts";
import { cookie, database, ipOf, readJson, reply, sameSite, tokenOf } from "@/server/http";

export const dynamic = "force-dynamic";
/** Who is signed in. */
export async function GET(req: Request) {
  const db = await database();
  if (!db) return reply({ accounts: false, shop: null });
  return reply({ accounts: true, shop: await shopFor(db, tokenOf(req)) });
}
export async function POST(req: Request) {
  if (!sameSite(req)) return reply({ ok: false, error: "badRequest" }, 403);
  const db = await database();
  if (!db) return reply({ ok: false, error: "off" }, 503);
  const body = z.object({ action: z.enum(["signup", "signin", "reset", "signout", "upi", "recovery", "delete"]), data: z.record(z.string(), z.unknown()).default({}) }).safeParse(await readJson(req, 4000).catch(() => null));
  if (!body.success) return reply({ ok: false, error: "badRequest" }, 400);
  const { action, data } = body.data, token = tokenOf(req);
  try {
    if (action === "signup" || action === "signin" || action === "reset") {
      const r = action === "signup" ? await signUp(db, data, ipOf(req)) : action === "signin" ? await signIn(db, data, ipOf(req)) : await resetPin(db, data, ipOf(req));
      if (!r.ok) return reply(r, r.error === "locked" ? 429 : 400);
      const { token: fresh, ...rest } = r;
      return reply(rest, 200, { "set-cookie": cookie(req, fresh) });
    }
    if (action === "signout") { await signOut(db, token); return reply({ ok: true }, 200, { "set-cookie": cookie(req, null) }); }
    const shop = await shopFor(db, token);
    if (!shop) return reply({ ok: false, error: "signedOut" }, 401);
    const r = action === "upi" ? await setUpi(db, shop, data.upiId) : action === "recovery" ? await newRecovery(db, shop, data.pin, ipOf(req)) : await deleteAccount(db, shop, data.pin, ipOf(req));
    if (!r.ok) return reply(r, r.error === "locked" ? 429 : 400);
    return reply(r, 200, action === "delete" ? { "set-cookie": cookie(req, null) } : undefined);
  } catch (e) {
    console.error("Account request failed:", (e as Error).message);
    return reply({ ok: false, error: "server" }, 500);
  }
}

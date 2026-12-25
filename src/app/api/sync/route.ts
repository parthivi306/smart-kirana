import { shopFor } from "@/server/accounts";
import { database, readJson, reply, sameSite, tokenOf } from "@/server/http";
import { Push, sync } from "@/server/sync";

export const dynamic = "force-dynamic";
export async function POST(req: Request) {
  if (!sameSite(req)) return reply({ error: "badRequest" }, 403);
  const db = await database();
  if (!db) return reply({ error: "off" }, 503);
  const shop = await shopFor(db, tokenOf(req));
  if (!shop) return reply({ error: "signedOut" }, 401);
  const body = Push.safeParse(await readJson(req, 3_000_000).catch(() => null));
  if (!body.success) return reply({ error: "badRequest" }, 400);
  try { return reply({ ...(await sync(db, shop.id, body.data)), shop }); }
  catch (e) { console.error("Sync failed:", (e as Error).message); return reply({ error: "server" }, 500); }
}

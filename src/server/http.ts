/** Cookie, origin and body-size checks shared by the account routes. */
import { getDb, type Db } from "./database";
import { SESSION_DAYS } from "./accounts";

const COOKIE = "sk_session";
export const tokenOf = (req: Request) => req.headers.get("cookie")?.match(/(?:^|;\s*)sk_session=([\w-]+)/)?.[1];
export function cookie(req: Request, token: string | null): string {
  const secure = new URL(req.url).protocol === "https:" || req.headers.get("x-forwarded-proto") === "https";
  return `${COOKIE}=${token ?? ""}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${token ? SESSION_DAYS * 86400 : 0}${secure ? "; Secure" : ""}`;
}
export const ipOf = (req: Request) => req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
export const reply = (body: unknown, status = 200, headers?: Record<string, string>) => Response.json(body, { status, headers: { "cache-control": "no-store", ...headers } });
/** Another website must not be able to act in his name: our own pages send this header, and others cannot. */
export function sameSite(req: Request): boolean {
  const origin = req.headers.get("origin"), host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  return req.headers.get("x-sk") === "1" && (!origin || !host || (URL.canParse(origin) && new URL(origin).host === host));
}
export async function readJson(req: Request, maxBytes: number): Promise<unknown> {
  const text = await req.text();
  if (text.length > maxBytes) throw new Error("tooLarge");
  return JSON.parse(text);
}
export async function database(): Promise<Db | null> {
  try { return await getDb(); } catch (e) { console.error("Database did not open:", (e as Error).message); return null; }
}

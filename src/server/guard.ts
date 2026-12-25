// Best-effort protection for a single local server. A public deployment needs a shared rate limiter and an access code.
/**
 * Paid AI routes answer only to people who have ACCESS_CODE. A hosted copy with no code set
 * does not use the paid services at all, so a stranger can never spend the owner's credit.
 */
export const allowed = (req: Request) => (process.env.ACCESS_CODE ? req.headers.get("x-access-code") === process.env.ACCESS_CODE : !process.env.VERCEL);
const hits = new Map<string, number[]>();
export function guard(req: Request, maxBytes: number): Response | null {
  if (Number(req.headers.get("content-length") ?? 0) > maxBytes) return Response.json({ error: "tooLarge" }, { status: 413 });
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0] ?? "local", now = Date.now();
  const list = (hits.get(ip) ?? []).filter((t) => now - t < 60000);
  if (list.length >= 40) return Response.json({ error: "slowDown" }, { status: 429 });
  list.push(now); hits.set(ip, list);
  return null;
}

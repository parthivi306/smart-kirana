import { z } from "zod";
import { allowed, guard } from "@/server/guard";
import { hasClaude, readPhoto } from "@/server/claude";
import type { PhotoResult } from "@/server/schema";
const row = (name: string, qty: number | null, unit: "kg" | "pc" | "dozen" | null, amount: number | null, customer: string | null = null, unsure = false) => ({ name, qty, unit, amount, customer, expiry: null, unsure });
/** Canned samples for when there is no key. The app labels them: the photo was NOT read. */
const SAMPLE: Record<string, PhotoResult> = {
  bill: { date: null, rows: [row("Maggi", 48, "pc", 576), row("Parle-G", 5, "dozen", 510), row("Cheeni", 25, "kg", 1000), row("Surf Excel", 12, "pc", 1560, null, true), row("Good Day biscuit", 24, "pc", 600)] },
  shelf: { date: null, rows: [row("Maggi", 66, "pc", null), row("Colgate", 9, "pc", null), row("Lux sabun", 16, "pc", null, null, true)] },
  khata: { date: null, rows: [row("Aata", 5, "kg", 200, "Sharma"), row("Tel", 1, "pc", 155, "Ramesh", true), row("", null, null, 340, "Geeta")] },
};
export async function POST(req: Request) {
  const stop = guard(req, 4_000_000); if (stop) return stop;
  const body = z.object({ kind: z.enum(["bill", "shelf", "khata"]), image: z.string().max(3_900_000).optional() }).safeParse(await req.json().catch(() => null));
  if (!body.success) return Response.json({ error: "badRequest" }, { status: 400 });
  const { kind, image } = body.data;
  if (!image || !hasClaude() || !allowed(req)) return Response.json({ result: SAMPLE[kind], sample: true });
  try { return Response.json({ result: await readPhoto(kind, image, "image/jpeg"), sample: false }); }
  catch (e) { console.error("Photo read failed:", (e as Error).message); return Response.json({ error: "photo" }, { status: 502 }); }
}

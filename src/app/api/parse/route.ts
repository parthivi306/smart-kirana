import { z } from "zod";
import { allowed, guard } from "@/server/guard";
import { hasClaude, parseWithClaude } from "@/server/claude";
import { readBasic } from "@/server/reader";
export async function POST(req: Request) {
  const stop = guard(req, 8_000); if (stop) return stop;
  const body = z.object({ text: z.string().min(1).max(1000) }).safeParse(await req.json().catch(() => null));
  if (!body.success) return Response.json({ error: "badRequest" }, { status: 400 });
  const { text } = body.data;
  if (hasClaude() && allowed(req)) {
    try { return Response.json({ result: await parseWithClaude(text), reader: "claude" }); }
    catch (e) { console.error("Claude parse failed, using the basic reader:", (e as Error).message); }
  }
  return Response.json({ result: readBasic(text), reader: "basic" });
}

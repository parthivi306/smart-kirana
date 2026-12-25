import { z } from "zod";
import { allowed, guard } from "@/server/guard";
const Reply = z.object({ transcript: z.string() });
export async function POST(req: Request) {
  const stop = guard(req, 4_000_000); if (stop) return stop;
  if (!allowed(req)) return Response.json({ error: "code" }, { status: 401 });
  const key = process.env.SARVAM_API_KEY;
  if (!key) return Response.json({ error: "noKey" }, { status: 503 });
  const form = await req.formData().catch(() => null), file = form?.get("file");
  if (!(file instanceof Blob)) return Response.json({ error: "badRequest" }, { status: 400 });
  const out = new FormData();
  const type = file.type.split(";")[0] || "audio/webm";
  out.set("file", new Blob([await file.arrayBuffer()], { type }), type.includes("mp4") ? "clip.mp4" : "clip.webm");
  out.set("model", process.env.SARVAM_MODEL || "saaras:v4");
  out.set("mode", "codemix");
  out.set("language_code", "unknown");
  try {
    const r = await fetch("https://api.sarvam.ai/speech-to-text", { method: "POST", headers: { "api-subscription-key": key }, body: out, signal: AbortSignal.timeout(25_000) });
    if (!r.ok) { console.error("Sarvam", r.status, (await r.text()).slice(0, 300)); return Response.json({ error: "speech" }, { status: 502 }); }
    return Response.json({ text: Reply.parse(await r.json()).transcript });
  } catch (e) { console.error("Sarvam failed:", (e as Error).message); return Response.json({ error: "speech" }, { status: 502 }); }
}

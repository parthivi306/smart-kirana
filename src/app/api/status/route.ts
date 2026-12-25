import { hasClaude } from "@/server/claude";
import { allowed } from "@/server/guard";
export const dynamic = "force-dynamic";
export function GET(req: Request) { const ok = allowed(req); return Response.json({ claude: ok && hasClaude(), sarvam: ok && !!process.env.SARVAM_API_KEY, locked: !ok && !!process.env.ACCESS_CODE, accounts: !!(process.env.DATABASE_URL ?? process.env.POSTGRES_URL) || !process.env.VERCEL }); }

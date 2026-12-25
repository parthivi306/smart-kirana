import { afterEach, describe, expect, it, vi } from "vitest";
import { allowed } from "@/server/guard";

const ask = (code?: string) => new Request("http://x/api/parse", { headers: code ? { "x-access-code": code } : {} });
afterEach(() => vi.unstubAllEnvs());

describe("who may use the paid AI services", () => {
  it("anyone on his own laptop, when no code is set", () => { vi.stubEnv("ACCESS_CODE", ""); vi.stubEnv("VERCEL", ""); expect(allowed(ask())).toBe(true); });
  it("nobody on a hosted copy without a code", () => { vi.stubEnv("ACCESS_CODE", ""); vi.stubEnv("VERCEL", "1"); expect(allowed(ask())).toBe(false); expect(allowed(ask("1234"))).toBe(false); });
  it("only those with the code, when one is set", () => { vi.stubEnv("ACCESS_CODE", "48291357"); vi.stubEnv("VERCEL", "1"); expect(allowed(ask("48291357"))).toBe(true); expect(allowed(ask("11111111"))).toBe(false); expect(allowed(ask())).toBe(false); });
});

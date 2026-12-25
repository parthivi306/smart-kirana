// Mic button behaviour with a pretend speech service: no real microphone or network is used.
import { chromium } from "playwright-core";
const b = await chromium.launch({ channel: "chrome" }), url = process.env.URL ?? "http://localhost:3000";
const ok = (n, v = true) => { console.log(v ? "ok  " : "FAIL", n); if (!v) process.exitCode = 1; };
const open = async (plan, ua) => {
  const c = await b.newContext({ viewport: { width: 1366, height: 768 }, ...(ua ? { userAgent: ua } : {}) }), p = await c.newPage(); p.setDefaultTimeout(6000);
  await p.addInitScript((plan) => {
    window.__runs = 0;
    window.SpeechRecognition = window.webkitSpeechRecognition = class {
      start() {
        const s = plan.runs[window.__runs++] ?? { say: [] }; this.t = []; this.parts = []; const at = (ms, f) => this.t.push(setTimeout(f, ms));
        if (s.error) return at(s.at ?? 50, () => { this.onerror?.({ error: s.error }); this.fin(); });
        at(plan.ready ?? 100, () => this.onaudiostart?.());
        for (const [ms, text] of s.say) at(ms, () => { this.parts.push(text); this.onresult?.({ results: this.parts.map((x) => [{ transcript: x }]) }); });
        if (s.end) at(s.end, () => this.fin());
      }
      fin() { this.t.forEach(clearTimeout); this.onend?.(); }
      stop() { setTimeout(() => this.fin(), 50); }
      abort() { this.fin(); }
    };
  }, plan);
  await p.goto(url); await p.getByRole("button", { name: "English" }).first().click(); await p.getByRole("button", { name: "Try the sample shop" }).click(); await p.getByText("3 jobs for today").waitFor(); await p.waitForTimeout(400);
  const m = await p.locator("button.mic").boundingBox(); await p.mouse.move(m.x + 40, m.y + 40);
  return { p, tap: async () => { await p.mouse.down(); await p.waitForTimeout(60); await p.mouse.up(); }, on: async () => (await p.locator("button.mic").getAttribute("data-on")) === "true", card: () => p.getByRole("dialog").innerText(), close: () => c.close() };
};
const test = async (n, plan, f, ua) => { let x; try { x = await open(plan, ua); await f(x); } catch (e) { ok(`${n}: ${e.message.split("\n")[0]}`, false); } finally { await x?.close(); } };
await Promise.all([
  test("click", { runs: [{ say: [[500, "2 kilo cheeni"], [2300, " 5 Maggi cash"]] }] }, async ({ p, tap }) => { await tap(); const t0 = Date.now(); await p.getByRole("dialog").waitFor({ timeout: 9000 }); const s = (Date.now() - t0) / 1000; const c = await p.getByRole("dialog").innerText(); ok(`click: a short pause does not cut him off, then it stops by itself (${s.toFixed(1)} s)`, s > 4.5 && s < 7.5 && /Sugar/.test(c) && /Maggi/.test(c)); }),
  test("hold", { runs: [{ say: [[400, "2 kilo cheeni"]], end: 1200 }, { say: [[300, "5 Maggi cash"]] }] }, async ({ p, on, card }) => { await p.mouse.down(); await p.waitForTimeout(5000); ok("hold: still listening after a long pause", await on()); await p.mouse.up(); await p.getByRole("dialog").waitFor(); const c = await card(); ok("hold: words before and after Chrome's own stop are both kept", /Sugar/.test(c) && /Maggi/.test(c)); }),
  test("early release", { ready: 1500, runs: [{ say: [[1900, "2 kilo cheeni cash"]] }] }, async ({ p, on, card }) => { await p.mouse.down(); await p.waitForTimeout(700); ok("says wait until the mic is ready", await p.getByText("One second").isVisible()); await p.mouse.up(); await p.waitForTimeout(100); ok("letting go before the mic is ready keeps listening", await on()); await p.getByRole("dialog").waitFor({ timeout: 9000 }); ok("early release: sale is read", /Sugar/.test(await card())); }),
  test("second tap", { runs: [{ say: [[300, "2 kilo cheeni cash"]] }] }, async ({ p, tap, card }) => { await tap(); await p.waitForTimeout(700); await tap(); const t0 = Date.now(); await p.getByRole("dialog").waitFor(); ok("second tap stops at once", Date.now() - t0 < 1800 && /Sugar/.test(await card())); }),
  test("android", { runs: [{ say: [[200, "2"], [350, "2 kilo"], [500, "2 kilo cheeni"], [650, "2 kilo cheeni cash"]] }] }, async ({ p, tap, card }) => { await tap(); await p.getByRole("dialog").waitFor({ timeout: 9000 }); const c = await card(); ok("Android repeats: one item, ₹90", (c.match(/Sugar/g) ?? []).length === 1 && c.includes("₹90")); }, "Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36"),
  test("blocked", { runs: [{ error: "not-allowed" }] }, async ({ p, tap, on }) => { await tap(); await p.getByText("The microphone is blocked").waitFor(); ok("blocked mic is explained at once", !(await on())); }),
  test("network", { runs: [{ error: "network", at: 600 }] }, async ({ p, tap, on }) => { await tap(); await p.getByText("Voice could not connect").waitFor(); ok("no connection is explained", !(await on())); }),
  test("silence", { runs: [{ say: [] }] }, async ({ p, tap, on }) => { await tap(); await p.getByText("Did not hear anything").waitFor({ timeout: 11000 }); ok("silence ends with a message", !(await on())); }),
]);
await b.close();

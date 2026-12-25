// Offline clip -> network returns -> Pending -> approved. Speech service is stubbed: no key is needed.
import { chromium } from "playwright-core";
const b = await chromium.launch({ channel: "chrome", args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] });
const c = await b.newContext({ viewport: { width: 360, height: 740 }, permissions: ["microphone"], serviceWorkers: "block" }), p = await c.newPage(); p.setDefaultTimeout(9000);
let calls = 0;
await p.route("**/api/status", (r) => r.fulfill({ json: { claude: false, sarvam: true } }));
await p.route("**/api/transcribe", (r) => (++calls === 1 ? r.fulfill({ status: 502, json: { error: "speech" } }) : r.fulfill({ json: { text: "Geeta ko 5 kilo aata udhaar" } })));
const btn = (n) => p.getByRole("button", { name: n }).first(), ok = (n, v) => { console.log(v ? "ok  " : "FAIL", n); if (!v) process.exitCode = 1; };
await p.goto(process.env.URL ?? "http://localhost:3000"); await btn("नमूना दुकान देखें").click(); await p.getByText("आज के 3 काम").waitFor(); await p.waitForTimeout(500);
await c.setOffline(true); await p.getByText("नेटवर्क नहीं है").waitFor();
const m = await btn("दबाकर बोलिए").boundingBox(); await p.mouse.move(m.x + 50, m.y + 50); await p.mouse.down(); await p.waitForTimeout(1500); await p.mouse.up();
await p.getByText("1 एंट्री नेटवर्क").waitFor(); ok("clip saved offline", true);
await c.setOffline(false); await p.getByText("1 एंट्री देखनी है").waitFor({ timeout: 15000 }); ok(`read after one failed try (${calls} calls)`, calls === 2);
await btn("1 एंट्री देखनी है").click(); await p.getByRole("dialog").getByRole("button", { name: "देखें" }).click(); await p.getByRole("dialog").getByText("₹200").first().waitFor(); await btn("सही है").click(); await p.getByText("खाते में लिख दिया").waitFor();
await p.waitForTimeout(400); const left = await p.evaluate(() => new Promise((res) => { const r = indexedDB.open("smart-kirana"); r.onsuccess = () => { const q = r.result.transaction("clips").objectStore("clips").count(); q.onsuccess = () => res(q.result); }; }));
ok("approved, audio deleted", left === 0);
await b.close();

// The awkward cases: forged requests, a phone that already has a khata, no network, double taps, zeros, the helper.
// Usage: node tests/edges.mjs <screenshot folder>. Start the app with a throwaway database (PGLITE_DIR=...).
import { chromium } from "playwright-core";
import fs from "node:fs";

const out = process.argv[2], url = process.env.URL ?? "http://localhost:3000";
const b = await chromium.launch({ channel: "chrome" }), errs = [];
const ok = (n, v = true) => { console.log(v ? "ok  " : "FAIL", n); if (!v) process.exitCode = 1; };
const nap = (p, n = 350) => p.waitForTimeout(n);
const step = async (n, p, f) => { try { await f(); } catch (e) { ok(`${n}: ${e.message.split("\n").slice(0, 4).join(" | ")}`, false); if (p) await p.screenshot({ path: `${out}/fail-${n.replace(/\W+/g, "-")}.png` }); } };
const D = (p) => p.getByRole("dialog"), last = (p) => D(p).last();
const B = (p, n, r = p) => r.getByRole("button", { name: n }).first();
const footer = (p, n) => p.locator("footer").last().getByRole("button", { name: n, exact: true });
const toast = (p, re) => p.getByRole("status").filter({ hasText: re }).waitFor();
const pad = async (p, digits) => { for (const x of String(digits)) await last(p).getByRole("button", { name: x, exact: true }).click(); await last(p).getByRole("button", { name: "OK", exact: true }).click(); await nap(p, 150); };
const field = async (p, label, digits) => { await last(p).getByRole("button", { name: label }).first().click(); await pad(p, digits); };
const rows = (p, store) => p.evaluate((s) => new Promise((res, rej) => { const r = indexedDB.open("smart-kirana"); r.onerror = () => rej(r.error); r.onsuccess = () => { const q = r.result.transaction(s).objectStore(s).getAll(); q.onsuccess = () => { res(q.result); r.result.close(); }; }; }), store);
const saved = async (p) => { await p.getByText("Written in the khata").waitFor(); await nap(p); };
const more = async (p) => { await B(p, "More").click(); await last(p).waitFor(); };
const shut = async (p) => { await B(p, "Close").click(); await nap(p); };

/** A phone that started an empty shop without any account. */
async function guest(name, start = "Start an empty shop, no account") {
  const c = await b.newContext({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true, acceptDownloads: true }), p = await c.newPage();
  p.setDefaultTimeout(7000);
  p.on("pageerror", (e) => errs.push(`${name}: ${e.message}`));
  p.on("console", (m) => m.type() === "error" && !/status of (400|401|429)|ERR_INTERNET_DISCONNECTED/.test(m.text()) && errs.push(`${name}: ${m.text()}`));
  await p.goto(url); await B(p, "English").click(); await B(p, start).click(); await p.locator("header h1").waitFor(); await nap(p);
  return { c, p };
}
const expense = async (p, rupees) => {
  await p.locator("main").getByRole("button", { name: "Write expense" }).click(); await footer(p, "Correct").click(); await nap(p);
  await last(p).getByRole("button", { name: "Transport" }).click(); if (!(await p.locator("output").count())) await last(p).getByRole("button", { name: /Total/ }).click();
  await pad(p, rupees); await footer(p, "Cash").click(); await saved(p);
};
const create = async (p, shop, mobile, pin) => { await p.getByRole("textbox", { name: "Shop name" }).fill(shop); await field(p, /Mobile number/, mobile); await field(p, /6-digit PIN/, pin); await field(p, /PIN again/, pin); };

await step("forged requests", null, async () => {
  const call = (path, { body = "{}", headers = {}, method = "POST" } = {}) => fetch(url + path, { method, headers: { "content-type": "application/json", ...headers }, ...(method === "POST" ? { body } : {}) });
  const ours = { "x-sk": "1" }, signin = JSON.stringify({ action: "signin", data: { phone: "9876543210", pin: "482913" } });
  ok("a post without our header is refused", (await call("/api/auth", { body: signin })).status === 403);
  ok("a post from another website is refused", (await call("/api/auth", { body: signin, headers: { ...ours, origin: "https://evil.example" } })).status === 403);
  ok("junk is refused", (await call("/api/auth", { body: "{not json", headers: ours })).status === 400);
  ok("an unknown action is refused", (await call("/api/auth", { body: '{"action":"dump"}', headers: ours })).status === 400);
  ok("an oversized sign-in is refused", (await call("/api/auth", { body: JSON.stringify({ action: "signin", data: { pin: "1".repeat(9000) } }), headers: ours })).status === 400);
  ok("no copy without signing in", (await call("/api/sync", { body: '{"since":0,"rows":{}}', headers: ours })).status === 401);
  ok("a made-up session is refused", (await call("/api/sync", { body: '{"since":0,"rows":{}}', headers: { ...ours, cookie: "sk_session=made-up" } })).status === 401);
  ok("nobody is signed in by default", (await (await call("/api/auth", { method: "GET" })).json()).shop === null);
  const home = await call("/", { method: "GET" });
  ok("the page cannot be framed by another site", home.headers.get("x-frame-options") === "DENY" && home.headers.get("x-content-type-options") === "nosniff");
});

const mobile = "8" + String(Math.floor(Math.random() * 1e9)).padStart(9, "0"), PIN = "039157";
const A = await guest("first phone");

await step("screen lock with a zero", A.p, async () => {
  const p = A.p;
  await more(p); await last(p).getByRole("button", { name: "Set PIN", exact: true }).first().click(); await pad(p, "0123"); await pad(p, "0123"); await nap(p);
  // Setting a PIN locks at once: whoever holds the phone has to know it.
  await p.screenshot({ path: `${out}/lock-empty.png` });
  for (const x of "01") await last(p).getByRole("button", { name: x, exact: true }).click();
  await p.screenshot({ path: `${out}/lock-typed.png` });
  for (const x of "23") await last(p).getByRole("button", { name: x, exact: true }).click();
  await last(p).getByRole("button", { name: "OK", exact: true }).click(); await nap(p, 500);
  ok("a screen PIN starting with 0 locks and opens", await p.locator("header h1").isVisible()); await shut(p);
});

await step("cash check with an empty box", A.p, async () => {
  const p = A.p;
  await p.locator("main").getByRole("button", { name: "Cash check" }).click(); await B(p, "Count and enter").click(); await pad(p, "0");
  await B(p, "Save count").click(); await last(p).getByText("Earlier counts").waitFor(); ok("a count of ₹0 can be saved"); await shut(p);
});

await step("sign up with own khata", A.p, async () => {
  const p = A.p; await expense(p, 80);
  await more(p); await last(p).getByRole("button", { name: "Create account" }).click(); await nap(p);
  ok("it says the khata on the phone will be saved", (await last(p).innerText()).includes("will be saved to your account"));
  await create(p, "Gupta Store", mobile, PIN);
  await A.c.setOffline(true); await footer(p, "Create my account").click(); await last(p).getByRole("alert").filter({ hasText: /No internet/ }).waitFor(); ok("signing up with no network is explained");
  await A.c.setOffline(false); await nap(p, 500);
  await footer(p, "Create my account").dblclick(); await last(p).getByText("I have written it down").waitFor(); ok("a double tap makes one account, with no error");
  await footer(p, "I have written it down").click(); await nap(p, 1500);
  const online = await p.evaluate(async () => (await (await fetch("/api/sync", { method: "POST", headers: { "content-type": "application/json", "x-sk": "1" }, body: '{"since":0,"rows":{}}' })).json()).rows);
  ok("what he wrote before the account is now saved online", online.txns?.length === 1 && online.txns[0].total === 8000);
  await p.reload(); await last(p).waitFor(); await nap(p, 600);
  // The screen lock is still his after a reload.
  await pad(p, "0123"); await nap(p, 600);
  ok("still signed in after closing and opening", (await p.locator("header h1").innerText()).includes("Gupta Store"));
});

const G = await guest("second phone");
await step("sign in over another khata", G.p, async () => {
  const p = G.p; await expense(p, 45);
  await more(p); await last(p).getByRole("button", { name: "Sign in", exact: true }).click(); await field(p, /Mobile number/, mobile); await field(p, /6-digit PIN/, PIN);
  await footer(p, "Sign in").click(); await p.getByRole("alertdialog").waitFor(); await p.screenshot({ path: `${out}/replace-ask.png` });
  ok("it asks before replacing this phone's khata", (await p.getByRole("alertdialog").innerText()).includes("backup"));
  await p.getByRole("alertdialog").getByRole("button", { name: "Cancel" }).click(); await nap(p);
  ok("saying no keeps everything", (await rows(p, "txns")).length === 1 && !(await rows(p, "settings"))[0].account);
  await footer(p, "Sign in").click();
  const [d] = await Promise.all([p.waitForEvent("download"), p.getByRole("alertdialog").getByRole("button", { name: "OK" }).click()]);
  await d.saveAs(`${out}/before-replace.json`);
  const backup = fs.readFileSync(`${out}/before-replace.json`, "utf8");
  ok("saying yes saves a backup file of the old khata first", backup.includes("4500"));
  await toast(p, /Signed in/); await nap(p, 800);
  const mine = await rows(p, "txns");
  ok("then the account's khata takes its place", mine.length === 1 && mine[0].total === 8000);
});

const H = await guest("helper phone", "Try the sample shop");
await step("helper limits", H.p, async () => {
  const p = H.p, enter = async (pin) => { await pad(p, pin); await nap(p, 600); };
  const lockAs = async (pin) => { await more(p); await last(p).getByRole("button", { name: "Lock now" }).click(); await nap(p, 500); await enter(pin); };
  const customerQr = async () => { await p.locator("nav").getByRole("button", { name: "Khata", exact: true }).click(); await p.locator("main li button").first().click(); await last(p).getByRole("button", { name: "Show UPI QR" }).click(); await nap(p, 500); };
  await more(p); await last(p).getByRole("button", { name: /Try Pro/ }).click(); await nap(p);
  await last(p).getByRole("button", { name: "Set PIN", exact: true }).first().click(); await pad(p, "1111"); await pad(p, "1111"); await nap(p, 500); await enter("1111");
  await last(p).getByRole("button", { name: "Set PIN", exact: true }).click(); await pad(p, "2222"); await pad(p, "2222"); await nap(p, 800); await shut(p);
  await lockAs("2222");
  if (await p.getByRole("button", { name: "Close" }).count()) await shut(p);
  ok("the helper's PIN opens helper mode", (await p.locator("header").first().innerText()).includes("Helper"));
  await more(p); const text = await last(p).innerText();
  ok("helper sees no account, loan or UPI settings", !text.includes("Your shop account") && !text.includes("Shop loan")); await shut(p);
  await customerQr(); ok("helper cannot add a UPI ID", (await last(p).innerText()).includes("Only the owner") && (await last(p).getByRole("textbox").count()) === 0);
  await p.goto(url); await last(p).waitFor().catch(() => {}); await enter("1111");
  await customerQr(); await field(p, /Mobile number/, "9876501234"); await last(p).getByRole("button", { name: /^@/ }).first().click(); await last(p).locator("img[data-upi]").waitFor();
  ok("owner can add it", (await last(p).getByRole("button", { name: "Change" }).count()) === 1);
  await p.goto(url); await nap(p, 700); await enter("2222");
  await customerQr(); await last(p).locator("img[data-upi]").waitFor();
  ok("helper can show the code but not change it", (await last(p).getByRole("button", { name: "Change" }).count()) === 0);
});

ok("no browser errors " + [...new Set(errs)].join(" | "), errs.length === 0);
await b.close();

// Accounts, copies between phones, loan screen and UPI QR. Usage: node tests/account.mjs <screenshot folder>
// It creates test shops: start the app with a throwaway database (PGLITE_DIR=...), never a real one.
import { chromium } from "playwright-core";
import fs from "node:fs";

const out = process.argv[2], url = process.env.URL ?? "http://localhost:3000";
const b = await chromium.launch({ channel: "chrome" }), errs = [];
const ok = (n, v = true) => { console.log(v ? "ok  " : "FAIL", n); if (!v) process.exitCode = 1; };
const num = () => "9" + String(Math.floor(Math.random() * 1e9)).padStart(9, "0");
const nap = (p, n = 350) => p.waitForTimeout(n);
const step = async (n, p, f) => { try { await f(); } catch (e) { ok(`${n}: ${e.message.split("\n").slice(0, 4).join(" | ")}`, false); await p.screenshot({ path: `${out}/fail-${n.replace(/\W+/g, "-")}.png` }); await p.goto(url); await nap(p, 800); } };

async function phone(name, { lang = "English", viewport = { width: 360, height: 740 } } = {}) {
  const c = await b.newContext({ viewport, hasTouch: viewport.width < 600, isMobile: viewport.width < 600, acceptDownloads: true }), p = await c.newPage();
  p.setDefaultTimeout(7000);
  p.on("pageerror", (e) => errs.push(`${name}: ${e.message}`));
  // A refused sign-in is an expected 400/401/429; anything else on the console is a fault.
  p.on("console", (m) => m.type() === "error" && !/status of (400|401|429)|ERR_INTERNET_DISCONNECTED/.test(m.text()) && errs.push(`${name}: ${m.text()}`));
  await p.goto(url); await p.getByRole("button", { name: lang }).first().click(); await nap(p, 200);
  return { c, p };
}

const D = (p) => p.getByRole("dialog"), last = (p) => D(p).last();
const B = (p, n, r = p) => r.getByRole("button", { name: n }).first();
const footer = (p, n) => p.locator("footer").last().getByRole("button", { name: n, exact: true });
const nav = async (p, n) => { await p.locator("nav").getByRole("button", { name: n, exact: true }).click(); await nap(p, 200); };
const shot = (p, n) => p.screenshot({ path: `${out}/${n}.png` });
const toast = (p, re) => p.getByRole("status").filter({ hasText: re }).waitFor();
const fits = async (p, n) => ok(`fits: ${n}`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll("main,[role=dialog] > div")].every((e) => e.scrollWidth <= e.clientWidth + 1)));
const pad = async (p, digits) => { for (const x of String(digits)) await last(p).getByRole("button", { name: x, exact: true }).click(); await last(p).getByRole("button", { name: "OK", exact: true }).click(); await nap(p, 150); };
const field = async (p, label, digits) => { await last(p).getByRole("button", { name: label }).first().click(); await pad(p, digits); };
/** What is in the phone's own database. */
const rows = (p, store) => p.evaluate((s) => new Promise((res, rej) => { const r = indexedDB.open("smart-kirana"); r.onerror = () => rej(r.error); r.onsuccess = () => { const q = r.result.transaction(s).objectStore(s).getAll(); q.onsuccess = () => { res(q.result); r.result.close(); }; }; }), store);
const say = async (p, text) => { await p.route("**/api/parse", (r) => r.continue({ postData: JSON.stringify({ text }) }), { times: 1 }); await nav(p, "Home"); if (!(await p.locator("main details[open]").count())) await p.locator("main summary").click(); await p.locator("main").getByRole("button", { name: /ek tel aur dedh/ }).click(); await last(p).waitFor(); };
const saved = async (p) => { await p.getByText("Written in the khata").waitFor(); await nap(p); };
const home = async (p) => { await p.goto(url); await nap(p, 900); };
/** More › Save now, and wait until it says everything is saved. */
const saveNow = async (p) => { await B(p, "More").click(); await last(p).getByRole("button", { name: "Save now" }).click(); await last(p).getByText(/Saved online at/).waitFor(); await nap(p, 600); await B(p, "Close").click(); await nap(p); };
const signIn = async (p, mobile, pin) => { await field(p, /Mobile number/, mobile); await field(p, /6-digit PIN/, pin); await footer(p, "Sign in").click(); };

const mobile = num(), PIN = "482913", NEW_PIN = "739104";
let recovery = "";
const A = await phone("phone A");

await step("sign up: checks", A.p, async () => {
  const p = A.p;
  await B(p, "Create account").click(); await last(p).waitFor(); await shot(p, "signup"); await fits(p, "sign up");
  const create = () => footer(p, "Create my account").click(), says = async (re) => { await last(p).getByRole("alert").filter({ hasText: re }).waitFor(); };
  await create(); await says(/shop name/); ok("sign up asks for the shop name first");
  await p.getByRole("textbox", { name: "Shop name" }).fill("Sharma Test Store");
  await create(); await says(/10-digit mobile/); ok("asks for a 10-digit number");
  await field(p, /Mobile number/, "12345"); await create(); await says(/10-digit mobile/); ok("a short number is refused");
  await field(p, /Mobile number/, mobile); await field(p, /6-digit PIN/, "111111"); await field(p, /PIN again/, "111111");
  await create(); await says(/Too easy/); ok("an easy PIN is refused by the server");
  await field(p, /6-digit PIN/, PIN); await field(p, /PIN again/, NEW_PIN);
  await create(); await says(/did not match/); ok("two different PINs are caught");
});

await step("sign up", A.p, async () => {
  const p = A.p;
  await field(p, /PIN again/, PIN); await last(p).getByRole("button", { name: "The sample shop" }).click();
  await footer(p, "Create my account").click();
  await last(p).getByRole("button", { name: "I have written it down" }).or(last(p).getByText("I have written it down")).first().waitFor();
  await shot(p, "recovery");
  recovery = (await last(p).locator("p.num").first().innerText()).replace(/\s/g, "");
  ok("a 10-digit recovery code is shown once", /^\d{10}$/.test(recovery));
  await footer(p, "I have written it down").click(); await nap(p, 600);
  ok("the header shows his shop name", (await p.locator("header h1").first().innerText()).includes("Sharma Test Store"));
  await saveNow(p); ok("sample khata is saved online");
  const jar = await A.c.cookies(), ck = jar.find((x) => x.name === "sk_session");
  ok("session cookie cannot be read by page scripts", !!ck?.httpOnly && ck.sameSite === "Lax" && (await p.evaluate(() => !document.cookie.includes("sk_session"))));
  ok("PIN is not kept on the phone", !JSON.stringify(await rows(p, "settings")).includes(PIN));
  await say(p, "maggie packet 1 for Abhinav"); await footer(p, "Cash").click(); await saved(p); await saveNow(p);
});

const B2 = await phone("phone B");
await step("second phone", B2.p, async () => {
  const p = B2.p;
  await B(p, "Sign in").click(); await signIn(p, mobile, PIN); await toast(p, /Signed in/);
  await nap(p, 900);
  const a = await rows(A.p, "txns"), mine = await rows(p, "txns");
  ok(`second phone gets every entry (${mine.length}/${a.length})`, mine.length === a.length && a.length > 1);
  ok("shop name comes with it", (await p.locator("header h1").first().innerText()).includes("Sharma Test Store"));
  await nav(p, "Khata"); await p.getByRole("searchbox").fill("abhinav"); await nap(p);
  ok("the customer named on a cash sale is there too", (await p.locator("main li").count()) === 1);
  await shot(p, "phoneB-khata"); await home(p);
  await say(p, "maggie packet 1 for Abhinav"); await footer(p, "Cash").click(); await saved(p); await saveNow(p);
  await saveNow(A.p);
  ok("an entry made on phone B reaches phone A", (await rows(A.p, "txns")).length === mine.length + 1);
  const ids = (await rows(A.p, "txns")).map((x) => x.id);
  ok("no entry is doubled", new Set(ids).size === ids.length);
});

await step("offline", A.p, async () => {
  const p = A.p, before = (await rows(p, "txns")).length;
  await A.c.setOffline(true); await nap(p, 600);
  await nav(p, "Home"); await p.getByRole("button", { name: "Bill", exact: true }).click(); await nap(p);
  await shot(p, "billing"); await fits(p, "billing");
  const all = await last(p).locator("button:has(b), .grid button").count();
  await last(p).getByRole("button", { name: "Ration", exact: true }).click(); await nap(p, 200);
  ok("category chips narrow the items", (await last(p).locator("button:has(b), .grid button").count()) < all);
  await last(p).getByRole("button", { name: /Sugar|Cheeni/i }).first().click(); await nap(p, 200);
  await last(p).getByRole("button", { name: /^Next/ }).click(); await nap(p); await footer(p, "Cash").click(); await saved(p);
  ok("a sale is written with no network", (await rows(p, "txns")).length === before + 1);
  await B(p, "More").click(); await last(p).getByText(/waiting to be saved online/).waitFor(); ok("it says what is not yet saved online");
  await shot(p, "waiting");
  await last(p).getByRole("button", { name: "Sign out" }).click(); await toast(p, /No internet/); ok("cannot sign out and lose entries while offline");
  await B(p, "Close").click();
  await A.c.setOffline(false);
  await nap(p, 3500);
  await B(p, "More").click(); await last(p).getByText(/Saved online at/).waitFor(); ok("saved by itself when the network returns"); await B(p, "Close").click(); await nap(p);
  await saveNow(B2.p);
  ok("phone B receives the offline sale", (await rows(B2.p, "txns")).length === before + 1);
});

await step("loan", A.p, async () => {
  const p = A.p; await home(p);
  await p.locator("main").getByRole("button", { name: /Shop loan/ }).click(); await last(p).waitFor(); await nap(p);
  await shot(p, "loan"); await fits(p, "loan");
  ok("loan screen says it is a demo", (await last(p).innerText()).includes("no lender is connected"));
  const offers = last(p).getByRole("button", { name: "Choose", exact: true });
  ok(`offers from more than one lender (${await offers.count()})`, (await offers.count()) >= 2);
  await offers.first().click(); await last(p).getByText("What a lender would get").waitFor(); await shot(p, "consent"); await fits(p, "consent");
  ok("nothing is noted before he agrees", (await rows(p, "loans")).length === 0);
  await footer(p, "I agree (demo)").click(); await toast(p, /Nothing was sent/); await nap(p);
  ok("agreeing notes one request on his own records", (await rows(p, "loans")).length === 1);
  await last(p).getByRole("button", { name: "Withdraw", exact: true }).click(); await nap(p);
  ok("a request can be withdrawn", (await rows(p, "loans"))[0].status === "withdrawn");
  const [d] = await Promise.all([p.waitForEvent("download"), last(p).getByRole("button", { name: "Download business statement" }).click()]);
  await d.saveAs(`${out}/statement.html`);
  const html = fs.readFileSync(`${out}/statement.html`, "utf8"), names = (await rows(p, "customers")).flatMap((x) => [x.name, ...x.aliases]).filter((x) => x.length > 3), body = html.replaceAll("Sharma Test Store", "");
  ok("statement has the shop name", html.includes("Sharma Test Store"));
  ok("statement names no customer", names.length > 0 && !names.some((n) => body.includes(n)));
  const sp = await A.c.newPage(); await sp.setContent(html); await sp.screenshot({ path: `${out}/statement.png`, fullPage: true }); await sp.close();
  await B(p, "Close").click(); await nap(p);
});

await step("upi", A.p, async () => {
  const p = A.p; await home(p);
  await p.locator("main").getByRole("button", { name: "Show UPI QR" }).click(); await last(p).waitFor();
  await last(p).getByRole("textbox").fill("not-an-id"); await last(p).getByRole("button", { name: "OK", exact: true }).click(); await toast(p, /not a UPI ID/); ok("a wrong UPI ID is refused");
  await last(p).getByRole("textbox").fill("");
  await field(p, /Mobile number/, mobile); await shot(p, "upi-setup"); await fits(p, "upi setup");
  await last(p).getByRole("button", { name: /^@/ }).first().click(); await last(p).locator("img[data-upi]").waitFor();
  const link = decodeURIComponent(await last(p).locator("img[data-upi]").getAttribute("data-upi"));
  ok("QR carries his UPI ID", link.startsWith("upi://pay?") && link.includes(`pa=${mobile}@`));
  await B(p, "Close").click(); await nap(p);
  await nav(p, "Khata"); await p.locator("main li button").first().click(); await nap(p);
  const [c] = await last(p).locator("p.num").allInnerTexts();
  await last(p).getByRole("button", { name: "Show UPI QR" }).click(); await last(p).locator("img[data-upi]").waitFor(); await nap(p);
  await shot(p, "upi-amount"); await fits(p, "upi with amount");
  const due = decodeURIComponent(await last(p).locator("img[data-upi]").getAttribute("data-upi")).match(/am=([\d.]+)/)?.[1];
  ok(`QR asks for what the customer owes (${c} → ${due})`, Number(due) === Number(c.replace(/[^\d.]/g, "")));
  const before = (await rows(p, "txns")).length;
  await footer(p, "Money came: write it").click(); await nap(p, 600);
  ok("nothing is written until he approves", (await rows(p, "txns")).length === before);
  await shot(p, "upi-confirm");
  await p.locator("footer").last().getByRole("button", { name: /^(Correct|UPI)$/ }).last().click(); await saved(p);
  const x = (await rows(p, "txns")).sort((m, n) => n.recordedAt - m.recordedAt)[0];
  ok("payment is written as UPI", x.type === "payment" && x.upi > 0 && x.cash === 0);
  await saveNow(p); await saveNow(B2.p); await home(B2.p);
  await B2.p.locator("main").getByRole("button", { name: "Show UPI QR" }).click(); await last(B2.p).locator("img[data-upi]").waitFor(); ok("UPI ID is the same on phone B"); await B(B2.p, "Close").click();
});

const C = await phone("phone C");
await step("forgot PIN", C.p, async () => {
  const p = C.p;
  await B(p, "Sign in").click(); await B(p, "Forgot PIN?").click(); await nap(p, 200);
  await field(p, /Mobile number/, mobile); await field(p, /Recovery code/, "0000000001"); await field(p, /New 6-digit PIN/, NEW_PIN); await field(p, /PIN again/, NEW_PIN);
  await footer(p, "Set new PIN").click(); await last(p).getByRole("alert").filter({ hasText: /wrong/ }).waitFor(); ok("a wrong recovery code is refused");
  await field(p, /Recovery code/, recovery); await shot(p, "reset"); await fits(p, "reset PIN");
  await footer(p, "Set new PIN").click(); await toast(p, /Signed in/); ok("recovery code sets a new PIN");
});

await step("old phone signed out", A.p, async () => {
  const p = A.p; await home(p); await nap(p, 1800);
  await nav(p, "Home"); await B(p, /Sign in again/).waitFor(); ok("a PIN reset signs the other phones out");
  await shot(p, "expired");
  const before = (await rows(p, "txns")).length;
  await say(p, "maggie packet 1 for Abhinav"); await footer(p, "Cash").click(); await saved(p);
  await B(p, /Sign in again/).click(); await nap(p, 300);
  await field(p, /6-digit PIN/, NEW_PIN); await footer(p, "Sign in").click(); await toast(p, /Signed in/); await nap(p);
  await saveNow(p); await saveNow(C.p);
  ok("entries made while signed out are kept and uploaded", (await rows(C.p, "txns")).length === before + 1);
});

await step("sign out", C.p, async () => {
  const p = C.p; await home(p);
  await B(p, "More").click(); await last(p).getByRole("button", { name: "Sign out" }).click(); await p.getByRole("alertdialog").getByRole("button", { name: "OK" }).click();
  await B(p, "Try the sample shop").waitFor(); await nap(p);
  ok("signing out leaves nothing of the shop on the phone", (await rows(p, "txns")).length === 0 && (await rows(p, "customers")).length === 0);
});

await step("lockout", C.p, async () => {
  const p = C.p;
  await B(p, "Sign in").click(); await field(p, /Mobile number/, mobile);
  for (let i = 0; i < 5; i++) { await field(p, /6-digit PIN/, "000001"); await footer(p, "Sign in").click(); await last(p).getByRole("alert").filter({ hasText: /wrong/ }).waitFor(); await nap(p, 100); }
  await field(p, /6-digit PIN/, NEW_PIN); await footer(p, "Sign in").click();
  await last(p).getByRole("alert").filter({ hasText: /Too many/ }).waitFor(); ok("after 5 wrong tries even the right PIN must wait");
  await shot(p, "locked");
});

const E = await phone("phone D");
await step("another shop", E.p, async () => {
  const p = E.p, other = num();
  await B(p, "Create account").click(); await last(p).getByRole("button", { name: "I already have an account" }).click(); await last(p).getByRole("button", { name: "Create a new account" }).click();
  await p.getByRole("textbox", { name: "Shop name" }).fill("Other Shop");
  await field(p, /Mobile number/, mobile); await field(p, /6-digit PIN/, PIN); await field(p, /PIN again/, PIN);
  await footer(p, "Create my account").click(); await last(p).getByRole("alert").filter({ hasText: /already has an account/ }).waitFor(); ok("one account per mobile number");
  await field(p, /Mobile number/, other); await footer(p, "Create my account").click(); await last(p).getByText("I have written it down").waitFor(); await footer(p, "I have written it down").click(); await nap(p, 900);
  ok("a new shop sees nothing of another shop", (await rows(p, "txns")).length === 0 && (await rows(p, "customers")).length === 0);
  await shot(p, "empty-account"); await fits(p, "empty account");
  await B(p, "More").click(); await shot(p, "more"); await fits(p, "more");
  await last(p).getByRole("button", { name: "Delete account" }).click(); await p.getByRole("alertdialog").getByRole("button", { name: "OK" }).click();
  await pad(p, "000001"); await toast(p, /wrong/); ok("deleting needs the right PIN");
  await last(p).getByRole("button", { name: "Delete account" }).click(); await p.getByRole("alertdialog").getByRole("button", { name: "OK" }).click();
  await pad(p, PIN); await toast(p, /Account deleted/); ok("account is deleted");
  await last(p).getByRole("button", { name: "Sign in", exact: true }).click(); await signIn(p, other, PIN);
  await last(p).getByRole("alert").filter({ hasText: /wrong/ }).waitFor(); ok("a deleted account cannot be opened");
});

const H = await phone("Hindi", { lang: "हिंदी" });
await step("hindi", H.p, async () => {
  const p = H.p; await shot(p, "hi-welcome"); await fits(p, "Hindi welcome");
  await B(p, "नया अकाउंट").click(); await last(p).waitFor(); await shot(p, "hi-signup"); await fits(p, "Hindi sign up");
  const raw = /\b(e|s|c|x|n)_[a-zA-Z]+\b/;
  ok("no untranslated keys on sign up", !raw.test(await last(p).innerText()));
  await B(p, "बंद करें").click(); await nap(p);
  await B(p, "नमूना दुकान देखें").click(); await p.locator("main button:has(svg.lucide-landmark)").waitFor(); await nap(p, 1200);
  await shot(p, "hi-home"); await fits(p, "Hindi home");
  await p.locator("main button:has(svg.lucide-landmark)").click(); await last(p).waitFor(); await nap(p);
  await shot(p, "hi-loan"); await fits(p, "Hindi loan");
  ok("no untranslated keys on loan", !raw.test(await last(p).innerText()));
});

const L = await phone("laptop", { viewport: { width: 1366, height: 768 } });
await step("laptop", L.p, async () => {
  const p = L.p; await shot(p, "laptop-welcome"); await fits(p, "laptop welcome");
  await B(p, "Create account").click(); await last(p).waitFor(); await shot(p, "laptop-signup"); await fits(p, "laptop sign up");
  await B(p, "Close").click(); await B(p, "Try the sample shop").click(); await nap(p, 1500);
  await shot(p, "laptop-home"); await fits(p, "laptop home");
  await p.locator("main").getByRole("button", { name: /Shop loan/ }).click(); await last(p).waitFor(); await nap(p); await shot(p, "laptop-loan"); await fits(p, "laptop loan");
});

ok("no browser errors " + [...new Set(errs)].join(" | "), errs.length === 0);
await b.close();

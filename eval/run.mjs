// Field-level accuracy of whichever reader the running app uses. Start the app first, then: npm run eval
import list from "./utterances.mjs";
import { sound } from "../src/lib/match.ts";
const url = process.env.URL ?? "http://localhost:3000";
const name = (a) => (a ?? "").split(/[\s-]+/).map(sound).filter((w) => !["ji", "vala"].includes(w)).join(" ") || null;
const weight = (q, u) => (q == null ? null : u === "kg" || u === "l" ? q * 1000 : u === "dozen" ? q * 12 : q);
const fam = (u) => (u === "kg" || u === "g" ? "g" : u === "l" || u === "ml" ? "ml" : u ? "pc" : null);
let right = 0, all = 0, perfect = 0, moneyRight = 0, moneyAll = 0; const fails = [], readers = new Set();
const one = async ({ text, x }, i) => {
  const r = await fetch(url + "/api/parse", { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": "eval-" + (i % 4) }, body: JSON.stringify({ text }) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const { result: g, reader } = await r.json(); readers.add(reader);
  const bad = [], f = (k, want, got, money) => { all++; if (money) moneyAll++; if (want === got) { right++; if (money) moneyRight++; } else bad.push(`${k}: wanted ${want}, got ${got}`); };
  f("intent", x.intent, g.intent); f("customer", name(x.customer), name(g.customer));
  for (const k of ["total", "cash", "upi", "udhaar"]) f(k, x[k] ?? null, g[k], true);
  f("rest", x.rest ?? null, g.rest); f("lossReason", x.lossReason ?? null, g.lossReason);
  f("expense", x.expense ?? null, g.expense ?? null); f("topic", x.topic ?? null, g.question?.topic ?? null); f("period", x.period ?? null, g.question?.period ?? null);
  const it = x.items ?? []; f("item count", it.length, g.items.length);
  it.forEach(([n, q, u, a], j) => { const h = g.items[j]; f(`item ${j + 1} name`, name(n), name(h?.name)); f(`item ${j + 1} qty`, weight(q, u), weight(h?.qty, h?.unit)); if (q != null) f(`item ${j + 1} unit`, fam(u), fam(h?.unit)); f(`item ${j + 1} rupees`, a ?? null, h?.amount ?? null, true); });
  if (bad.length) fails.push(`"${text}"\n    ${bad.join("\n    ")}`); else perfect++;
};
for (let i = 0; i < list.length; i += 6) await Promise.all(list.slice(i, i + 6).map((c, j) => one(c, i + j)));
const pc = (a, b) => `${a}/${b} (${((100 * a) / b).toFixed(1)}%)`;
console.log(`Reader: ${[...readers].join(", ")}\nFields right: ${pc(right, all)}\nMoney fields right: ${pc(moneyRight, moneyAll)}\nWhole sentence right: ${pc(perfect, list.length)}\n${fails.length ? "\nFailures:\n  " + fails.join("\n  ") : ""}`);

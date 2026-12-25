"use client";
import { useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { ChevronRight, HandCoins, MessageCircle, Phone, Undo2 } from "lucide-react";
import { db } from "@/lib/db";
import { cashFlow, dailySales, emptyDraft, lastClosing, newId, orderList, supplierBalance, topItems } from "@/lib/engine";
import { undo } from "@/lib/ledger";
import { matchName } from "@/lib/match";
import { addDays, basis, dayKey, fmt, fmtQty } from "@/lib/money";
import type { Txn, TxnType } from "@/lib/types";
import { useApp, type Key } from "./ctx";
import { Btn, Card, Chip, Empty, NumPad, SayName, Sheet, Stepper, Tag } from "./ui";
import { TxnRow } from "./Home";
import { openMessage } from "./router";

const plain = (s: string) => s.replace("Demo: ", "");

/** One entry in full: what was heard, what was written, bill and undo. */
export function TxnSheet({ id }: { id: string }) {
  const app = useApp(), { t, lang, books, sku, cust, owner, ask, actor, toast, close, settings, dists } = app;
  const [pad, setPad] = useState(false), x = books.txns.find((y) => y.id === id);
  if (!x) return null;
  const c = books.customers.find((y) => y.id === x.customerId), sup = dists.find((d) => d.id === x.supplierId), undone = books.txns.some((y) => y.reversesId === id);
  const date = new Date(x.at).toLocaleString(lang === "hi" ? "hi-IN" : "en-IN", { day: "numeric", month: "long", hour: "numeric", minute: "2-digit" });
  const lines = x.lines.flatMap((l) => { const s = books.skus.find((y) => y.id === l.skuId); return s ? [{ n: sku(s), q: fmtQty(l.qty, s.unit, lang), a: l.amount }] : []; });
  const bill = t("billText", { shop: t("shop"), date, list: lines.length ? lines.map((l) => `${l.n} ${l.q}: ${fmt(l.a)}`).join("\n") : t("onlyAmount"), total: fmt(x.total), due: x.udhaar ? t("billDue", { amt: fmt(x.udhaar) }) + "\n" : "" });
  const send = (phone?: string) => openMessage(app, "wa", phone, bill);
  return (
    <Sheet title={t(x.type as Key)} footer={!undone && x.type !== "reversal" && <div className="flex gap-2">
      {owner && x.id !== "d-open" && <Btn className="flex-1" icon={<Undo2 />} onClick={() => ask(t("undoAsk"), () => void undo(id, actor).then(() => { close(); toast(t("undone")); }))}>{t("undo")}</Btn>}
      {x.type === "sale" && <Btn tone="ink" className="flex-[2]" icon={<MessageCircle />} onClick={() => (settings.demo || c?.phone ? send(c?.phone) : setPad(true))}>{t("sendBill")}</Btn>}
    </div>}>
      <div className="ledger rounded-2xl py-3 pr-4">
        <p className="text-soft">{date} {undone && <Tag tone="due">{t("reversal")}</Tag>}</p>
        {(c || sup || x.expense) && <p className="ledger-row py-2 text-2xl font-bold">{c ? cust(c) : sup ? plain(sup.name) : t(`x_${x.expense!}`)}</p>}
        {lines.map((l, i) => <div key={i} className="ledger-row flex min-h-12 items-center gap-3"><span className="flex-1 font-bold">{l.n}</span><span className="num">{l.q}</span><span className="num w-24 text-right font-bold">{fmt(l.a)}</span></div>)}
        <div className="flex items-baseline justify-between py-2"><b className="text-xl">{t("total")}</b><b className={`num text-4xl ${undone ? "text-soft line-through" : "text-ink"}`}>{fmt(x.total)}</b></div>
        {(["cash", "upi", "udhaar"] as const).filter((m) => x[m] > 0).map((m) => <p key={m} className="flex justify-between"><span>{t(m === "udhaar" && x.type === "stockIn" ? "owe" : m)}</span><b className="num">{fmt(x[m])}</b></p>)}
      </div>
      {x.reason && <p className="mt-3 px-1">{t("whyLoss")} <b>{t(`r_${x.reason}` as Key)}</b></p>}
      {x.heard && <p className="mt-3 px-1 text-soft">{t("heard")}: <q className="text-text">{x.heard}</q></p>}
      <p className="mt-1 px-1 text-soft">{t("wroteBy")}: {t(x.actor === "owner" ? "ownerW" : "helperMode")}</p>
      {pad && <NumPad title={t("phone")} max={10} digits onClose={() => setPad(false)} onOk={(_, raw) => { if (raw.length !== 10) return toast(t("tryAgain")); setPad(false); send(raw); }} />}
    </Sheet>
  );
}

const KINDS: TxnType[] = ["sale", "payment", "stockIn", "expense", "supplierPay", "stockLoss", "badDebt"];
export function History() {
  const { t, lang, books, today } = useApp(), [kind, setKind] = useState<TxnType | "all">("all"), [n, setN] = useState(60);
  const list = useMemo(() => books.txns.filter((x) => kind === "all" || x.type === kind).sort((a, b) => b.at - a.at), [books.txns, kind]);
  const days = new Map<string, Txn[]>(); for (const x of list.slice(0, n)) { const d = dayKey(x.at); days.set(d, [...(days.get(d) ?? []), x]); }
  const label = (d: string) => (d === today ? t("today") : new Date(d + "T12:00").toLocaleDateString(lang === "hi" ? "hi-IN" : "en-IN", { weekday: "long", day: "numeric", month: "long" }));
  return (
    <Sheet title={t("allEntries")}>
      <div className="mb-4 flex gap-2 no-bar overflow-x-auto pb-1"><Chip on={kind === "all"} onClick={() => setKind("all")}>{t("all")}</Chip>{KINDS.map((k) => <Chip key={k} on={kind === k} onClick={() => setKind(k)}>{t(k as Key)}</Chip>)}</div>
      {!list.length && <Empty>{t("noStock")}</Empty>}
      <div className="space-y-4">{[...days].map(([d, xs]) => <section key={d}><h3 className="mb-1 text-lg font-bold capitalize">{label(d)}</h3><div className="ledger rounded-2xl pr-3">{xs.map((x) => <TxnRow key={x.id} x={x} />)}</div></section>)}</div>
      {list.length > n && <Btn className="mt-4 w-full" onClick={() => setN(n + 100)}>{t("see")} +</Btn>}
    </Sheet>
  );
}

/** Does the cash box match the khata? The gap usually means a sale nobody wrote down. */
export function DayClose() {
  const { t, books, today, toast, lang } = useApp(), past = useLiveQuery(() => db.closings.orderBy("at").reverse().toArray(), []);
  const [open, setOpen] = useState<number | null>(null), [cnt, setCnt] = useState<number | null>(null), [pad, setPad] = useState<"open" | "cnt" | null>(null);
  if (!past) return null;
  const f = cashFlow(books.txns, today), opening = open ?? lastClosing(past, today)?.counted ?? 0, should = opening + f.net, diff = cnt === null ? 0 : cnt - should;
  const row = (l: string, v: number) => <div className="ledger-row flex min-h-12 items-center justify-between"><span>{l}</span><b className="num text-xl">{fmt(v)}</b></div>;
  // One count a day, named by its day: counting again replaces it, on every phone.
  const save = async () => { await db.closings.where("day").equals(today).delete(); await db.closings.put({ id: today, at: Date.now(), day: today, opening, expected: should, counted: cnt! }); setCnt(null); toast(t("done")); };
  return (
    <Sheet title={t("dayClose")} footer={cnt === null ? <Btn tone="gold" className="w-full min-h-16 text-xl" onClick={() => setPad("cnt")}>{t("countNow")}</Btn> : <Btn tone="got" className="w-full min-h-16 text-xl" onClick={() => void save()}>{t("saveCount")}</Btn>}>
      <p className="mb-3 text-lg">{t("dayCloseD")}</p>
      <div className="ledger rounded-2xl py-1 pr-4">
        <button type="button" onClick={() => setPad("open")} className="ledger-row flex min-h-14 w-full items-center justify-between text-left"><span>{t("opening")}</span><b className="num text-xl underline decoration-dotted underline-offset-4">{fmt(opening)}</b></button>
        {row(t("cashSales"), f.sales)}{row(t("collected"), f.collected)}{row(t("cashOut"), -(f.expenses + f.suppliers))}
        <div className="flex items-baseline justify-between py-3"><b className="text-xl">{t("shouldBe")}</b><b className="num text-4xl text-ink">{fmt(should)}</b></div>
      </div>
      {cnt !== null && <div role="status" className={`mt-4 rounded-2xl p-4 ${diff === 0 ? "bg-got-bg text-got" : "bg-due-bg text-due"}`}><button type="button" onClick={() => setPad("cnt")} className="flex min-h-12 w-full justify-between text-text"><span>{t("counted")}</span><b className="num text-xl underline decoration-dotted">{fmt(cnt)}</b></button><p className="text-2xl font-bold">{diff === 0 ? t("boxMatch") : t(diff < 0 ? "boxLess" : "boxMore", { amt: fmt(Math.abs(diff)) })}</p>{diff > 0 && <p className="text-text">{t("boxHint")}</p>}</div>}
      {past.length > 0 && <><h3 className="mt-6 mb-2 text-xl font-bold">{t("pastCounts")}</h3><div className="ledger rounded-2xl pr-4">{past.slice(0, 14).map((c) => { const g = c.counted - c.expected; return <div key={c.id} className="ledger-row flex min-h-12 items-center justify-between"><span>{new Date(c.at).toLocaleDateString(lang === "hi" ? "hi-IN" : "en-IN", { day: "numeric", month: "short" })}</span><b className="num">{fmt(c.counted)}</b><Tag tone={g ? "due" : "got"}>{g ? t(g < 0 ? "boxLess" : "boxMore", { amt: fmt(Math.abs(g)) }) : t("boxMatch")}</Tag></div>; })}</div></>}
      {pad && <NumPad title={`₹ ${t(pad === "open" ? "opening" : "counted")}`} zero onClose={() => setPad(null)} onOk={(n) => { const p = Math.round(n * 100); if (pad === "open") setOpen(p); else setCnt(p); setPad(null); }} />}
    </Sheet>
  );
}

/** Everything that is running low, one list per wholesaler, sent in one message. */
export function Orders() {
  const app = useApp(), { t, lang, books, sku, dists } = app;
  const base = useMemo(() => orderList(books, Date.now()), [books]), [chg, setChg] = useState<Record<string, number>>({});
  const qty = (id: string, d: number) => chg[id] ?? d;
  const groups = [...dists.map((d) => ({ d, rows: base.filter((r) => dists.find((x) => x.categories.includes(r.sku.category))?.id === d.id) })), { d: null, rows: base.filter((r) => !dists.some((x) => x.categories.includes(r.sku.category))) }].filter((g) => g.rows.length);
  return (
    <Sheet title={t("orderList")}>
      <p className="mb-4">{t("orderListD")}</p>
      {!base.length && <Empty>{t("a_reorder0")}</Empty>}
      <div className="space-y-4">{groups.map((g) => { const on = g.rows.filter((r) => qty(r.sku.id, r.order) > 0); return (
        <Card key={g.d?.id ?? "none"}><h3 className="mb-1 text-xl font-bold">{g.d ? plain(g.d.name) : t("whichSupplier")} {g.d?.demo && <Tag>{t("demo")}</Tag>}</h3>
          {g.rows.map((r) => { const step = r.sku.unit === "pc" ? 1 : 5 * basis(r.sku.unit); return <div key={r.sku.id} className="ledger-row flex items-center gap-2 py-2"><div className="min-w-0 flex-1"><b className="block leading-tight">{sku(r.sku)}</b><span className="text-base text-soft">{t("left", { q: fmtQty(r.good, r.sku.unit, lang) })}</span></div><Stepper text={fmtQty(qty(r.sku.id, r.order), r.sku.unit, lang)} onStep={(n) => setChg({ ...chg, [r.sku.id]: Math.max(0, qty(r.sku.id, r.order) + n * step) })} /></div>; })}
          <Btn tone="ink" className="mt-3 w-full" icon={<MessageCircle />} disabled={!on.length} onClick={() => { if (openMessage(app, "wa", g.d?.phone, t("orderMsg", { list: on.map((r) => `• ${sku(r.sku)}: ${fmtQty(qty(r.sku.id, r.order), r.sku.unit, lang)}`).join("\n") })) && g.d) void db.referrals.add({ id: newId(), at: Date.now(), distributorId: g.d.id, skuId: on[0].sku.id }); }}>{t("sendOrder")}</Btn></Card>); })}</div>
    </Sheet>
  );
}

export function Suppliers() {
  const { t, books, dists, open, toast } = useApp();
  const list = dists.map((d) => ({ d, b: supplierBalance(d.id, books.txns) })).sort((a, b) => b.b - a.b);
  return (
    <Sheet title={t("supplierKhata")}>
      <section className="ledger mb-4 rounded-2xl py-3 pr-4"><p className="text-lg font-bold">{t("youOwe")}</p><p className="num text-5xl font-bold text-due">{fmt(list.reduce((n, x) => n + Math.max(0, x.b), 0))}</p></section>
      <SayName label={t("addSupplier")} onName={(name) => { if (matchName(name, dists, (d) => [d.name]).length) return toast(t("exists")); void db.distributors.add({ id: newId(), name, categories: [], demo: false }); }} />
      <div className="mt-4 space-y-2">{list.map(({ d, b }) => <button key={d.id} type="button" onClick={() => open({ k: "supplierkhata", id: d.id })} className="soft flex min-h-18 w-full items-center gap-2 rounded-2xl bg-white p-4 text-left"><b className="flex-1 text-lg leading-tight">{plain(d.name)} {d.demo && <Tag>{t("demo")}</Tag>}</b><b className={`num text-xl ${b > 0 ? "text-due" : "text-got"}`}>{b > 0 ? fmt(b) : t("oweNothing")}</b><ChevronRight className="text-soft" /></button>)}</div>
    </Sheet>
  );
}
export function SupplierKhata({ id }: { id: string }) {
  const { t, books, dists, open, toast } = useApp(), [pad, setPad] = useState(false), d = dists.find((x) => x.id === id);
  if (!d) return null;
  const b = supplierBalance(id, books.txns), hist = books.txns.filter((x) => x.supplierId === id).sort((a, c) => c.at - a.at);
  return (
    <Sheet title={plain(d.name)} footer={b > 0 && <Btn tone="ink" className="w-full min-h-16 text-xl" icon={<HandCoins />} onClick={() => open({ k: "confirm", draft: { ...emptyDraft("supplierPay", "tap"), supplierId: id, total: b } })}>{t("payThem")}</Btn>}>
      <section className="ledger mb-4 rounded-2xl py-3 pr-4"><p className="text-lg font-bold">{b > 0 ? t("youOwe") : t("oweNothing")}</p><p className={`num text-5xl font-bold ${b > 0 ? "text-due" : "text-got"}`}>{fmt(b)}</p></section>
      {!d.demo && <Btn className="mb-4 w-full" icon={<Phone />} onClick={() => setPad(true)}>{d.phone ?? t("addPhone")}</Btn>}
      <h3 className="mb-2 text-xl font-bold">{t("history")}</h3>{hist.length ? <div className="ledger rounded-2xl pr-3">{hist.map((x) => <TxnRow key={x.id} x={x} />)}</div> : <Empty>{t("noStock")}</Empty>}
      {pad && <NumPad title={t("phone")} max={10} digits onClose={() => setPad(false)} onOk={(_, raw) => { if (raw.length !== 10) return toast(t("tryAgain")); void db.distributors.update(id, { phone: raw }); setPad(false); }} />}
    </Sheet>
  );
}

/** One series, so no legend. The readout above the bars is the tooltip: hover, tap or tab to any day. */
export function SalesChart() {
  const { t, lang, books } = useApp(), data = useMemo(() => dailySales(books, Date.now()), [books]), [sel, setSel] = useState<number | null>(null);
  const max = Math.max(1, ...data.map((d) => d.total)), i = sel ?? data.length - 1, loc = lang === "hi" ? "hi-IN" : "en-IN", date = (d: string, o: Intl.DateTimeFormatOptions) => new Date(d + "T12:00").toLocaleDateString(loc, o);
  return (
    <Card><div className="flex items-baseline justify-between gap-2"><h2 className="text-lg font-bold">{t("chart14")}</h2></div>
      <p aria-live="polite" className="text-soft"><b className="num text-2xl text-text">{fmt(data[i].total)}</b> {i === data.length - 1 ? t("today") : date(data[i].day, { weekday: "short", day: "numeric", month: "short" })}</p>
      <div className="mt-2 flex h-32 items-stretch border-b-2 border-rule" onPointerLeave={() => setSel(null)}>
        {data.map((d, n) => <button key={d.day} type="button" aria-label={`${date(d.day, { day: "numeric", month: "long" })}: ${fmt(d.total)}`} onPointerEnter={() => setSel(n)} onFocus={() => setSel(n)} onBlur={() => setSel(null)} onClick={() => setSel(n)} className="flex flex-1 items-end justify-center px-[3px]"><span className={`block w-full max-w-7 rounded-t ${n === i ? "bg-ink" : "bg-[#8b9bd4]"}`} style={{ height: d.total ? `max(3px, ${(d.total / max) * 100}%)` : 0 }} /></button>)}
      </div>
      <div className="mt-1 flex justify-between text-base text-soft"><span>{date(data[0].day, { day: "numeric", month: "short" })}</span><span>{t("today")}</span></div>
    </Card>
  );
}
export function TopItems() {
  const { t, lang, books, sku, today, open } = useApp(), list = useMemo(() => topItems(books, addDays(today, -6), today), [books, today]);
  if (!list.length) return null;
  return <Card><h2 className="mb-1 text-lg font-bold">{t("topSold")}</h2><ol>{list.map((x) => <li key={x.sku.id}><button type="button" onClick={() => open({ k: "sku", id: x.sku.id })} className="ledger-row flex min-h-14 w-full items-center gap-2 text-left"><b className="flex-1 leading-tight">{sku(x.sku)}</b><span className="text-base text-soft">{fmtQty(x.qty, x.sku.unit, lang)}</span><b className="num w-24 text-right">{fmt(x.amount)}</b></button></li>)}</ol></Card>;
}

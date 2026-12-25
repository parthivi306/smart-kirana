"use client";
import { useMemo } from "react";
import { BadgePercent, Calculator, ClipboardList, Clock, HandCoins, PackagePlus, ScrollText, Truck, Wallet, WifiOff } from "lucide-react";
import { emptyDraft, summarise, threeTasks } from "@/lib/engine";
import { expiryText, when } from "@/lib/answers";
import { fmt, fmtQty } from "@/lib/money";
import type { Txn } from "@/lib/types";
import { useApp, type Key } from "./ctx";
import { Card, Empty, Tag } from "./ui";
import { SalesChart, TopItems } from "./Extra";

export function TxnRow({ x }: { x: Txn }) {
  const { t, lang, books, sku, cust, open, dists } = useApp();
  const undone = books.txns.some((y) => y.reversesId === x.id), c = books.customers.find((y) => y.id === x.customerId), sup = dists.find((y) => y.id === x.supplierId);
  const what = x.expense ? t(`x_${x.expense}`) : x.lines.slice(0, 3).map((l) => { const s = books.skus.find((y) => y.id === l.skuId); return s ? `${sku(s)} ${fmtQty(l.qty, s.unit, lang)}` : ""; }).join(", ") + (x.lines.length > 3 ? " …" : "");
  const who = c ? cust(c) : sup?.name.replace("Demo: ", ""), out = x.type === "expense" || x.type === "supplierPay", bad = x.type === "stockLoss" || x.type === "badDebt" || (x.type === "sale" && x.udhaar > 0);
  const label = x.type === "sale" ? [x.cash && t("cash"), x.upi && t("upi"), x.udhaar && t("udhaar")].filter(Boolean).join(" + ") : t(x.type as Key);
  return (
    <button type="button" onClick={() => open({ k: "txn", id: x.id })} className="ledger-row flex min-h-16 w-full items-center gap-2 py-2 text-left">
      <span className={`min-w-0 flex-1 ${undone ? "line-through opacity-60" : ""}`}>
        <b className="block truncate leading-snug">{who ?? (what || t(x.type as Key))}</b>
        <span className="block truncate text-base text-soft">{new Date(x.at).toLocaleString(lang === "hi" ? "hi-IN" : "en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}{who && what ? ` · ${what}` : ""}{x.actor === "helper" ? ` · ${t("by_helper")}` : ""}</span>
      </span>
      <span className="shrink-0 text-right">
        <b className={`num block text-lg leading-tight ${undone || x.type === "reversal" ? "text-soft" : x.type === "stockIn" || out ? "text-ink" : bad ? "text-due" : "text-got"}`}>{out ? "−" : ""}{fmt(x.total)}</b>
        <span className="text-base text-soft">{undone ? t("reversal") : label}</span>
      </span>
    </button>
  );
}

const SAMPLES = ["शर्मा जी के नाम पे 2 किलो आटा और एक फॉर्च्यून तेल लिख दो", "50 rupaye ki cheeni cash", "Ramesh ko 450 ka saman, 200 cash, 150 UPI, baaki udhaar", "ek tel aur dedh kilo chawal", "10 packet Maggi 120 rupaye aaya", "Geeta ne 200 rupaye diye cash", "bijli ka bill 850 rupaye cash"];
export function Home() {
  const { t, lang, books, today, sku, cust, open, handleText, clips, online, settings, owner, wide } = useApp();
  const s = useMemo(() => summarise(books, today, today), [books, today]);
  const tasks = useMemo(() => threeTasks(books, Date.now()), [books]);
  const recent = useMemo(() => [...books.txns].sort((a, b) => b.recordedAt - a.recordedAt).slice(0, 6), [books.txns]);
  const ready = clips.filter((c) => c.status === "ready").length;
  const quick = ([[PackagePlus, "addStock", () => open({ k: "tap", kind: "stock" })], [Wallet, "addExpense", () => open({ k: "confirm", draft: emptyDraft("expense", "tap") })], [ClipboardList, "orderList", () => open({ k: "orders" })], [Calculator, "dayClose", () => open({ k: "dayclose" })], [Truck, "supplierKhata", () => open({ k: "suppliers" })], [ScrollText, "allEntries", () => open({ k: "history" })]] as const).filter(([, k]) => owner || (k !== "dayClose" && k !== "supplierKhata"));
  const notes = <>
      {!online && <p className="flex items-center gap-2 rounded-xl bg-ink-deep p-3 font-bold text-white"><WifiOff className="shrink-0" />{t("offline")}</p>}
      {clips.length > 0 && <button type="button" onClick={() => open({ k: "pending" })} className="flex min-h-14 w-full items-center gap-2 rounded-xl bg-gold px-4 text-left font-bold text-ink-deep"><Clock className="shrink-0" />{ready ? t("pending", { n: ready }) : t("waitingNet", { n: clips.length })}</button>}

  </>;
  const summary = <section className="ledger rounded-2xl pt-3 pr-4 pb-1">
        <div className="flex items-baseline justify-between"><h2 className="text-lg font-bold">{t("todaySale")}</h2><span className="text-base text-soft">{t("entries", { n: s.count })}</span></div>
        <p className="num ledger-row pb-1 text-5xl font-bold text-ink">{fmt(s.sales)}</p>
        <dl className="flex flex-wrap justify-between gap-x-3 py-2">
          {(["cash", "upi", "udhaar"] as const).map((k) => <div key={k}><dt className="text-base text-soft">{t(k)}</dt><dd className={`num text-lg font-bold ${k === "udhaar" ? "text-due" : "text-got"}`}>{fmt(s[k])}</dd></div>)}
        </dl>
        {s.collected > 0 && <p className="border-t border-rule py-2 text-base">{t("collected")}: <b className="num text-got">{fmt(s.collected)}</b></p>}
      </section>;
  const jobs = <section>
        <h2 className="mb-2 text-xl font-bold">{t("threeTasks")}</h2>
        {!tasks.length && <Empty>{t("noTasks")}</Empty>}
        <ol className="space-y-2">
          {tasks.map((k, i) => {
            const v = k.kind === "collect" ? { I: HandCoins, c: "text-due", a: t("taskCollect", { name: cust(k.customer), amt: fmt(k.amount) }), b: k.customer.promised ? t("taskLate", { d: when(t, k.customer.promised, today) }) : t("taskNoDate"), btn: t("remind"), go: () => open({ k: "customer", id: k.customer.id }) }
              : k.kind === "expiry" ? { I: BadgePercent, c: "text-due", a: t("taskExpiry", { item: sku(k.alert.sku), qty: fmtQty(k.alert.qty, k.alert.sku.unit, lang), when: expiryText(t, k.alert.batch.expiry!, today) }), b: "", btn: t("see"), go: () => open({ k: "sku", id: k.alert.sku.id }) }
              : { I: Truck, c: "text-ink", a: t("taskReorder", { item: sku(k.low.sku), when: k.low.days <= 0 ? t("today") : k.low.days === 1 ? t("tomorrow") : t("inDays", { n: k.low.days }) }), b: t("left", { q: fmtQty(k.low.good, k.low.sku.unit, lang) }), btn: t("reorder"), go: () => open({ k: "supplier", id: k.low.sku.id }) };
            return <li key={i} className="flex items-center gap-3 soft rounded-2xl bg-white p-3"><v.I size={30} className={`shrink-0 ${v.c}`} /><div className="min-w-0 flex-1"><p className="font-bold leading-snug">{v.a}</p>{v.b && <p className="text-base text-soft">{v.b}</p>}</div><button type="button" onClick={v.go} className="min-h-14 shrink-0 rounded-xl bg-ink px-3 font-bold text-white active:bg-ink-deep">{v.btn}</button></li>;
          })}
        </ol>
      </section>;
  const latest = <section><div className="mb-2 flex items-center justify-between"><h2 className="text-xl font-bold">{t("recent")}</h2><button type="button" onClick={() => open({ k: "history" })} className="min-h-12 px-2 font-bold text-ink underline underline-offset-4">{t("allEntries")}</button></div>
        {recent.length ? <div className="ledger rounded-2xl pr-2">{recent.map((x) => <TxnRow key={x.id} x={x} />)}</div> : <Empty>{t("noEntries")}</Empty>}
      </section>;
  const samples = settings.demo && <Card><p className="mb-2 flex items-center justify-between gap-2 font-bold">{t("tryThese")}<Tag>{t("demo")}</Tag></p>
        <div className="space-y-2">{SAMPLES.map((x) => <button key={x} type="button" disabled={!online} onClick={() => void handleText(x)} className="block min-h-14 w-full rounded-xl bg-desk px-3 py-2 text-left leading-snug disabled:opacity-50">“{x}”</button>)}</div></Card>;
  const work = <section><h2 className="mb-2 text-xl font-bold">{t("quick")}</h2><div className="grid grid-cols-3 gap-2">{quick.map(([I, k, go]) => <button key={k} type="button" onClick={go} className="soft flex min-h-24 flex-col items-center justify-center gap-1 rounded-2xl bg-white p-2 text-center text-base leading-tight font-bold text-ink"><I size={28} />{t(k)}</button>)}</div></section>;
  if (wide) return <div className="space-y-5">{notes}<div className="grid grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] items-start gap-5"><div className="space-y-5">{summary}{work}{owner && <SalesChart />}{owner && <TopItems />}</div><div className="space-y-5">{jobs}{latest}{samples}</div></div></div>;
  return <div className="space-y-4">{notes}{summary}{jobs}{work}{owner && <SalesChart />}{latest}{owner && <TopItems />}{samples}</div>;
}

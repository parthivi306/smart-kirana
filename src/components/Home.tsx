"use client";
import { useMemo } from "react";
import { BadgePercent, Calculator, ChevronDown, ChevronRight, ClipboardList, Clock, HandCoins, Landmark, PackagePlus, QrCode, Truck, Wallet, WifiOff } from "lucide-react";
import { balances, emptyDraft, summarise, threeTasks } from "@/lib/engine";
import { expiryText, when } from "@/lib/answers";
import { fmt, fmtQty } from "@/lib/money";
import type { Txn } from "@/lib/types";
import { useApp, type Key } from "./ctx";
import { Card, Empty, Tag } from "./ui";
import { SalesChart } from "./Extra";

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
  const { t, lang, books, today, sku, cust, open, handleText, clips, online, settings, owner, wide, go } = useApp();
  const s = useMemo(() => summarise(books, today, today), [books, today]);
  const tasks = useMemo(() => threeTasks(books, Date.now()), [books]);
  const recent = useMemo(() => [...books.txns].sort((a, b) => b.recordedAt - a.recordedAt).slice(0, 4), [books.txns]);
  const due = useMemo(() => [...balances(books.txns).values()].reduce((n, x) => n + Math.max(0, x), 0), [books]);
  const ready = clips.filter((c) => c.status === "ready").length;
  const quick = ([[PackagePlus, "addStock", "bg-got-bg text-got", () => open({ k: "tap", kind: "stock" })], [Wallet, "addExpense", "bg-due-bg text-due", () => open({ k: "confirm", draft: emptyDraft("expense", "tap") })], [ClipboardList, "orderList", "bg-desk text-ink", () => open({ k: "orders" })], [Calculator, "dayClose", "bg-gold/25 text-ink-deep", () => open({ k: "dayclose" })]] as const).filter(([, k]) => owner || k !== "dayClose");
  const notes = <>
      {owner && settings.account?.expired && <button type="button" onClick={() => open({ k: "account", start: "signin" })} className="min-h-14 w-full rounded-2xl bg-due px-4 text-left font-bold text-white">{t("signInAgain")}</button>}
      {!online && <p className="flex items-center gap-2 rounded-2xl bg-ink-deep p-3 font-bold text-white"><WifiOff className="shrink-0" />{t("offline")}</p>}
      {clips.length > 0 && <button type="button" onClick={() => open({ k: "pending" })} className="flex min-h-14 w-full items-center gap-2 rounded-2xl bg-gold px-4 text-left font-bold text-ink-deep"><Clock className="shrink-0" />{ready ? t("pending", { n: ready }) : t("waitingNet", { n: clips.length })}</button>}
  </>;
  const summary = <section className="hero overflow-hidden rounded-3xl text-white">
      <div className="p-5 pb-4">
        <div className="flex items-baseline justify-between gap-2"><h2 className="text-lg font-semibold text-white/80">{t("todaySale")}</h2><span className="text-base text-white/70">{t("entries", { n: s.count })}</span></div>
        <p className={`num mt-1 leading-none font-bold tracking-tight ${fmt(s.sales).length > 11 ? "text-4xl" : fmt(s.sales).length > 9 ? "text-5xl" : "text-6xl"}`}>{fmt(s.sales)}</p>
        <dl className="mt-4 flex flex-wrap gap-2">
          {(["cash", "upi", "udhaar"] as const).map((k) => <div key={k} className="min-w-max flex-1 rounded-2xl border border-white/15 bg-white/10 px-2 py-2"><dt className="text-base text-white/75">{t(k)}</dt><dd className="num text-lg font-bold">{fmt(s[k])}</dd></div>)}
        </dl>
        {s.collected > 0 && <p className="mt-3 text-base text-white/85">{t("collected")}: <b className="num">{fmt(s.collected)}</b></p>}
      </div>
      <button type="button" onClick={() => go("khata")} className="goldbar flex min-h-14 w-full items-center gap-2 px-5 text-left font-bold text-ink-deep"><HandCoins className="shrink-0" /><span className="flex-1">{t("toCollect")}</span><span className="num text-2xl">{fmt(due)}</span><ChevronRight className="shrink-0" /></button>
    </section>;
  const jobs = <section>
        <h2 className="mb-2 px-1 text-xl font-bold">{t("threeTasks")}</h2>
        {!tasks.length && <Empty>{t("noTasks")}</Empty>}
        <ol className="soft divide-y divide-rule rounded-3xl bg-white px-3">
          {tasks.map((k, i) => {
            const v = k.kind === "collect" ? { I: HandCoins, c: "bg-due-bg text-due", a: t("taskCollect", { name: cust(k.customer), amt: fmt(k.amount) }), b: k.customer.promised ? t("taskLate", { d: when(t, k.customer.promised, today) }) : t("taskNoDate"), btn: t("remind"), go: () => open({ k: "customer", id: k.customer.id }) }
              : k.kind === "expiry" ? { I: BadgePercent, c: "bg-gold/25 text-ink-deep", a: t("taskExpiry", { item: sku(k.alert.sku), qty: fmtQty(k.alert.qty, k.alert.sku.unit, lang), when: expiryText(t, k.alert.batch.expiry!, today) }), b: "", btn: t("see"), go: () => open({ k: "sku", id: k.alert.sku.id }) }
              : { I: Truck, c: "bg-desk text-ink", a: t("taskReorder", { item: sku(k.low.sku), when: k.low.days <= 0 ? t("today") : k.low.days === 1 ? t("tomorrow") : t("inDays", { n: k.low.days }) }), b: t("left", { q: fmtQty(k.low.good, k.low.sku.unit, lang) }), btn: t("reorder"), go: () => open({ k: "supplier", id: k.low.sku.id }) };
            return <li key={i} className="flex items-center gap-3 py-3"><span className={`grid size-12 shrink-0 place-items-center rounded-full ${v.c}`}><v.I size={26} /></span><div className="min-w-0 flex-1"><p className="font-bold leading-snug">{v.a}</p>{v.b && <p className="text-base text-soft">{v.b}</p>}</div><button type="button" onClick={v.go} className="min-h-14 shrink-0 rounded-2xl border-2 border-rule px-3 font-bold text-ink active:bg-desk">{v.btn}</button></li>;
          })}
        </ol>
      </section>;
  const latest = <section><div className="mb-2 flex items-center justify-between px-1"><h2 className="text-xl font-bold">{t("recent")}</h2><button type="button" onClick={() => open({ k: "history" })} className="min-h-14 px-2 font-bold text-ink">{t("allEntries")} ›</button></div>
        {recent.length ? <div className="recent soft rounded-3xl bg-white px-4">{recent.map((x) => <TxnRow key={x.id} x={x} />)}</div> : <Empty>{t("noEntries")}</Empty>}
      </section>;
  const samples = settings.demo && <details className="soft group rounded-3xl bg-white px-4">
      <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-2 font-bold"><span className="flex-1">{t("tryThese")}</span><Tag>{t("demo")}</Tag><ChevronDown className="shrink-0 group-open:rotate-180" /></summary>
      <div className="space-y-2 pb-4">{SAMPLES.map((x) => <button key={x} type="button" disabled={!online} onClick={() => void handleText(x)} className="block min-h-14 w-full rounded-2xl bg-desk px-3 py-2 text-left leading-snug disabled:opacity-50">“{x}”</button>)}</div></details>;
  const work = <section className={`soft grid gap-1 rounded-3xl bg-white p-2 ${owner ? "grid-cols-4" : "grid-cols-3"}`}>{quick.map(([I, k, tone, run]) => <button key={k} type="button" onClick={run} className="flex min-h-24 flex-col items-center justify-start gap-2 rounded-2xl px-1 py-2 text-center text-base leading-tight font-bold text-ink active:bg-desk"><span className={`grid size-14 place-items-center rounded-2xl ${tone}`}><I size={28} /></span>{t(k)}</button>)}</section>;
  const money = owner && <section className="grid grid-cols-2 gap-2">
      <button type="button" onClick={() => open({ k: "upi" })} className="soft flex min-h-20 items-center gap-3 rounded-3xl bg-white p-3 text-left"><span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-desk text-ink"><QrCode size={28} /></span><b className="leading-tight">{t("showQr")}</b></button>
      <button type="button" onClick={() => open({ k: "loan" })} className="soft flex min-h-20 items-center gap-3 rounded-3xl bg-white p-3 text-left"><span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-gold/25 text-ink-deep"><Landmark size={28} /></span><span className="min-w-0 leading-tight"><b className="block">{t("loanTitle")}</b><Tag>{t("demo")}</Tag></span></button>
    </section>;
  if (wide) return <div className="space-y-5">{notes}<div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] items-start gap-6"><div className="space-y-5">{summary}{work}{money}{owner && <SalesChart />}</div><div className="space-y-5">{jobs}{latest}{samples}</div></div></div>;
  return <div className="space-y-5">{notes}{summary}{work}{jobs}{money}{latest}{samples}</div>;
}

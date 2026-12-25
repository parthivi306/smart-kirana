"use client";
import { useState } from "react";
import { BookUser, ChevronRight, BellRing, HandCoins, HeartCrack, MessageCircle, MessageSquareText, Phone, QrCode, Truck } from "lucide-react";
import { balanceOf, balances, emptyDraft, newId } from "@/lib/engine";
import { when } from "@/lib/answers";
import { db } from "@/lib/db";
import { addDays, fmt } from "@/lib/money";
import { LANGS, makeT } from "@/i18n";
import type { Lang } from "@/lib/types";
import { useApp } from "./ctx";
import { Btn, Card, Chip, Empty, NumPad, SayName, SearchBox, Sheet, Tag } from "./ui";
import { matchName, searchHit } from "@/lib/match";
import { TxnRow } from "./Home";
import { openMessage } from "./router";

export function Khata() {
  const { t, books, cust, open, today, toast, owner } = useApp(), [q, setQ] = useState(""), [adding, setAdding] = useState(false);
  const last = new Map<string, number>(), owed = balances(books.txns);
  for (const x of books.txns) if (x.customerId) last.set(x.customerId, Math.max(last.get(x.customerId) ?? 0, x.recordedAt));
  const list = books.customers.map((c) => ({ c, b: owed.get(c.id) ?? 0 })).sort((x, y) => y.b - x.b || (last.get(y.c.id) ?? 0) - (last.get(x.c.id) ?? 0)), shown = list.filter((x) => searchHit(q, [x.c.name, ...x.c.aliases])), sum = list.reduce((n, x) => n + Math.max(0, x.b), 0), due = list.filter((x) => x.b > 0 && x.c.promised && x.c.promised <= today);
  return (
    <div className="space-y-4">
      <section className="ledger rounded-2xl py-3 pr-4"><h2 className="text-lg font-bold">{t("totalUdhaar")}</h2><p className="num text-5xl font-bold text-due">{fmt(sum)}</p></section>
      {due.length > 0 && <button type="button" onClick={() => open({ k: "customer", id: due[0].c.id })} className="flex min-h-16 w-full items-center gap-3 rounded-2xl bg-gold px-4 text-left text-ink-deep"><BellRing className="shrink-0" /><span className="flex-1"><b className="block">{t("remindersDue", { n: due.length })}</b><span className="text-base">{t("remindNext", { name: cust(due[0].c) })}</span></span><ChevronRight className="shrink-0" /></button>}
      <div className="flex gap-2"><div className="min-w-0 flex-1"><SearchBox value={q} onChange={setQ} /></div><Btn tone="ink" onClick={() => setAdding(!adding)}>+ {t("addCustomer")}</Btn></div>
      {adding && <SayName label={t("addCustomer")} onName={(name) => { const hit = matchName(name, books.customers, (c) => [c.name, ...c.aliases]); if (hit.length) { toast(t("exists")); return open({ k: "customer", id: hit[0] }); } const id = newId(); void db.customers.add({ id, name, aliases: [], lang: "hi" }).then(() => { setAdding(false); open({ k: "customer", id }); }); }} />}
      {owner && <Btn className="w-full" icon={<Truck />} onClick={() => open({ k: "suppliers" })}>{t("supplierKhata")}</Btn>}
      {!list.length && <Empty>{t("noCustomers")}</Empty>}
      <ul className="grid gap-2 xl:grid-cols-2">{shown.map(({ c, b }) => {
        const late = b > 0 && c.promised && c.promised <= today;
        return <li key={c.id}><button type="button" onClick={() => open({ k: "customer", id: c.id })} className="flex min-h-18 w-full items-center gap-3 soft rounded-2xl bg-white p-3 text-left"><BookUser className="shrink-0 text-ink" /><span className="min-w-0 flex-1"><b className="block truncate text-xl leading-tight">{cust(c)}</b>{b > 0 && <span className={`text-base ${late ? "font-bold text-due" : "text-soft"}`}>{c.promised ? t(late ? "taskLate" : "promise", { d: when(t, c.promised, today) }) + (late ? "" : `: ${when(t, c.promised, today)}`) : t("taskNoDate")}</span>}</span><span className={`num text-xl font-bold ${b > 0 ? "text-due" : "text-got"}`}>{b > 0 ? fmt(b) : t("oweNothing")}</span><ChevronRight className="shrink-0 text-soft" /></button></li>;
      })}</ul>
    </div>
  );
}

export function CustomerSheet({ id }: { id: string }) {
  const app = useApp(), { t, books, cust, today, open, owner, ask, settings } = app;
  const [pad, setPad] = useState(false);
  const c = books.customers.find((x) => x.id === id);
  if (!c) return null;
  const bal = balanceOf(id, books.txns), hist = books.txns.filter((x) => x.customerId === id).sort((a, b) => b.at - a.at || b.recordedAt - a.recordedAt);
  // What was still owed after each entry, so a dispute can be settled line by line.
  const after = new Map(hist.map((x, i) => [x.id, balanceOf(id, hist.slice(i))]));
  const msg = LANGS[c.lang].remindText.replace("{name}", cust({ ...c })).replace("{amt}", fmt(bal));
  const theirs = (makeT(c.lang)("remindText", { name: c.lang === "en" ? (c.aliases.find((a) => /^[A-Z]/.test(a)) ?? c.name) : c.name, amt: fmt(bal) }) || msg) + (settings.upiId ? " " + makeT(c.lang)("payByUpi", { id: settings.upiId }) : "");
  const send = (ch: "wa" | "sms") => { if (!settings.demo && !c.phone) return setPad(true); openMessage(app, ch, c.phone, theirs); };
  const contacts = (navigator as unknown as { contacts?: { select(p: string[], o: { multiple: boolean }): Promise<{ tel?: string[] }[]> } }).contacts;
  const savePhone = (raw: string) => { const d = raw.replace(/\D/g, "").slice(-10); if (d.length === 10) void db.customers.update(id, { phone: d }); else app.toast(t("tryAgain")); setPad(false); };
  return (
    <Sheet key={id} title={cust(c)} footer={bal > 0 && <Btn tone="got" className="w-full min-h-16 text-xl" icon={<HandCoins />} onClick={() => open({ k: "confirm", draft: { ...emptyDraft("payment", "tap"), customerId: id, total: bal } })}>{t("gotMoney")}</Btn>}>
      <div className="space-y-4">
        <section className="ledger rounded-2xl py-3 pr-4"><p className="text-lg font-bold">{bal > 0 ? t("udhaar") : t("oweNothing")}</p><p className={`num text-5xl font-bold ${bal > 0 ? "text-due" : "text-got"}`}>{fmt(bal)}</p></section>
        {bal > 0 && <Card className="space-y-3">
          <p className="rounded-xl bg-desk p-3">{theirs}</p>
          <div className="flex items-center gap-2"><span className="flex-1 text-base text-soft">{t("msgLang")}</span>{(Object.keys(LANGS) as Lang[]).map((l) => <Chip key={l} on={c.lang === l} onClick={() => void db.customers.update(id, { lang: l })}>{LANGS[l].langName}</Chip>)}</div>
          <div className="grid grid-cols-2 gap-2"><Btn tone="ink" icon={<MessageCircle />} onClick={() => send("wa")}>{t("whatsapp")}</Btn><Btn icon={<MessageSquareText />} onClick={() => send("sms")}>{t("sms")}</Btn></div>
          <Btn tone="gold" className="w-full" icon={<QrCode />} onClick={() => open({ k: "upi", amount: bal, customerId: id })}>{t("showQr")}</Btn>
          {settings.demo && <p className="text-base"><Tag>{t("demo")}</Tag> {t("demoPhone")}: {settings.demoPhone ?? t("notAdded")}</p>}
        </Card>}
        {bal > 0 && <Card><p className={`mb-2 font-bold ${c.promised && c.promised <= today ? "text-due" : ""}`}>{c.promised && c.promised <= today ? t("taskLate", { d: when(t, c.promised, today) }) : t("promise") + (c.promised ? `: ${when(t, c.promised, today)}` : "")}</p><div className="flex flex-wrap gap-2">{[1, 7, 15, 30].map((n) => <Chip key={n} on={c.promised === addDays(today, n)} onClick={() => void db.customers.update(id, { promised: addDays(today, n) })}>{n === 1 ? t("tomorrow") : t("days", { n })}</Chip>)}</div></Card>}
        <Card><p className="mb-2 flex items-center gap-2 font-bold"><Phone size={20} />{c.phone ?? t("phone")}</p><div className="flex gap-2">{contacts && <Btn className="flex-1" onClick={() => void contacts.select(["tel"], { multiple: false }).then((r) => r[0]?.tel?.[0] && savePhone(r[0].tel[0])).catch(() => {})}>{t("pickContact")}</Btn>}<Btn className="flex-1" onClick={() => setPad(true)}>{t("addPhone")}</Btn></div></Card>
        <section><h3 className="mb-2 text-xl font-bold">{t("history")}</h3><div className="ledger rounded-2xl pr-2">{hist.map((x) => <div key={x.id}><TxnRow x={x} /><p className="num -mt-1 pb-1 text-right text-base text-soft">{t("balanceAfter", { a: fmt(after.get(x.id)!) })}</p></div>)}</div></section>
        {bal > 0 && owner && <button type="button" onClick={() => ask(t("giveUpAsk", { amt: fmt(bal) }), () => open({ k: "confirm", draft: { ...emptyDraft("badDebt", "tap"), customerId: id, total: bal } }))} className="flex min-h-14 w-full items-center justify-center gap-2 font-bold text-due"><HeartCrack />{t("giveUp")}</button>}
      </div>
      {pad && <NumPad title={t("phone")} max={10} digits onClose={() => setPad(false)} onOk={(_, raw) => savePhone(raw)} />}
    </Sheet>
  );
}

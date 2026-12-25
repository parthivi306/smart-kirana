"use client";
import { useState } from "react";
import { BookUser, ChevronRight, HandCoins, HeartCrack, MessageCircle, MessageSquareText, Phone, Truck } from "lucide-react";
import { balanceOf, emptyDraft, newId } from "@/lib/engine";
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
  const last = (id: string) => books.txns.reduce((n, x) => (x.customerId === id ? Math.max(n, x.recordedAt) : n), 0);
  const list = books.customers.map((c) => ({ c, b: balanceOf(c.id, books.txns) })).sort((x, y) => y.b - x.b || last(y.c.id) - last(x.c.id)), shown = list.filter((x) => searchHit(q, [x.c.name, ...x.c.aliases])), sum = list.reduce((n, x) => n + Math.max(0, x.b), 0);
  return (
    <div className="space-y-4">
      <section className="ledger rounded-2xl py-3 pr-4"><h2 className="text-lg font-bold">{t("totalUdhaar")}</h2><p className="num text-5xl font-bold text-due">{fmt(sum)}</p></section>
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
  const bal = balanceOf(id, books.txns), hist = books.txns.filter((x) => x.customerId === id).sort((a, b) => b.at - a.at);
  const msg = LANGS[c.lang].remindText.replace("{name}", cust({ ...c })).replace("{amt}", fmt(bal));
  const theirs = makeT(c.lang)("remindText", { name: c.lang === "en" ? (c.aliases.find((a) => /^[A-Z]/.test(a)) ?? c.name) : c.name, amt: fmt(bal) }) || msg;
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
          {settings.demo && <p className="text-base"><Tag>{t("demo")}</Tag> {t("demoPhone")}: {settings.demoPhone ?? t("notSet")}</p>}
        </Card>}
        {bal > 0 && <Card><p className="mb-2 font-bold">{t("promise")}{c.promised && `: ${when(t, c.promised, today)}`}</p><div className="flex flex-wrap gap-2">{[1, 7, 15, 30].map((n) => <Chip key={n} on={c.promised === addDays(today, n)} onClick={() => void db.customers.update(id, { promised: addDays(today, n) })}>{n === 1 ? t("tomorrow") : t("days", { n })}</Chip>)}</div></Card>}
        <Card><p className="mb-2 flex items-center gap-2 font-bold"><Phone size={20} />{c.phone ?? t("phone")}</p><div className="flex gap-2">{contacts && <Btn className="flex-1" onClick={() => void contacts.select(["tel"], { multiple: false }).then((r) => r[0]?.tel?.[0] && savePhone(r[0].tel[0])).catch(() => {})}>{t("pickContact")}</Btn>}<Btn className="flex-1" onClick={() => setPad(true)}>{t("addPhone")}</Btn></div></Card>
        <section><h3 className="mb-2 text-xl font-bold">{t("history")}</h3><div className="ledger rounded-2xl pr-2">{hist.map((x) => <TxnRow key={x.id} x={x} />)}</div></section>
        {bal > 0 && owner && <button type="button" onClick={() => ask(t("giveUpAsk", { amt: fmt(bal) }), () => open({ k: "confirm", draft: { ...emptyDraft("badDebt", "tap"), customerId: id, total: bal } }))} className="flex min-h-14 w-full items-center justify-center gap-2 font-bold text-due"><HeartCrack />{t("giveUp")}</button>}
      </div>
      {pad && <NumPad title={t("phone")} max={10} onClose={() => setPad(false)} onOk={(_, raw) => savePhone(raw)} />}
    </Sheet>
  );
}

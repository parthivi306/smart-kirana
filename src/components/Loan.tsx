"use client";
import { useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { Check, FileDown, Landmark } from "lucide-react";
import { db } from "@/lib/db";
import { newId } from "@/lib/engine";
import { download } from "@/lib/files";
import { MIN_DAYS, offers, profile, score, statement, type Offer } from "@/lib/loan";
import { fmt } from "@/lib/money";
import { useApp, type Key } from "./ctx";
import { Btn, Card, Sheet, Tag } from "./ui";

/** Loan readiness. A demonstration: it says so at the top, and nothing goes to any lender. */
export function Loan() {
  const { t, lang, books, settings, today, toast } = useApp(), [chosen, setChosen] = useState<Offer | null>(null);
  const p = useMemo(() => profile(books, Date.now()), [books]), s = useMemo(() => score(p), [p]), list = useMemo(() => offers(s.limit), [s.limit]);
  const requests = useLiveQuery(() => db.loans.orderBy("at").reverse().toArray(), []) ?? [];
  const shop = settings.shopName ?? t("shop");
  async function agree(o: Offer) {
    await db.loans.add({ id: newId(), at: Date.now(), lender: o.lender, amount: o.amount, months: o.months, status: "demo" });
    setChosen(null); toast(t("demoSent"));
  }
  if (chosen) return (
    <Sheet title={t("consentT")} onClose={() => setChosen(null)} footer={<Btn tone="got" className="w-full min-h-16 text-xl" icon={<Check />} onClick={() => void agree(chosen)}>{t("agree")}</Btn>}>
      <p className="mb-3 rounded-2xl bg-gold p-3 font-bold text-ink-deep">{t("loanDemo")}</p>
      <p className="mb-2 text-xl font-bold">{chosen.lender} · {fmt(chosen.amount)}</p>
      <ul className="soft list-disc space-y-2 rounded-2xl bg-white py-4 pr-4 pl-8">{t("consentList").split("|").map((x) => <li key={x}>{x}</li>)}</ul>
    </Sheet>
  );
  return (
    <Sheet title={t("loanTitle")}>
      <div className="space-y-4">
        <p className="rounded-2xl bg-gold p-3 font-bold text-ink-deep">{t("loanDemo")}</p>
        <section className="hero rounded-3xl p-5 text-white">
          <p className="text-white/80">{s.eligible ? t("upTo") : t("yourScore")}</p>
          <p className="num text-5xl font-bold">{s.eligible ? fmt(s.limit) : `${s.total}/100`}</p>
          <p className="mt-1 text-base text-white/85">{s.eligible ? t("notOffer") : p.days < MIN_DAYS ? t("needDays", { n: MIN_DAYS - p.days }) : t("needSales")}</p>
        </section>
        <Card><h3 className="mb-2 flex items-center justify-between text-xl font-bold">{t("yourScore")}<span className="num">{s.total}/100</span></h3>
          {s.points.map((x) => <div key={x.key} className="mb-2"><p className="flex justify-between gap-2"><span>{t(`s_${x.key}` as Key)}</span><b className="num">{x.got}/{x.max}</b></p><div className="h-2 rounded-full bg-desk"><div className="h-2 rounded-full bg-got" style={{ width: `${(x.got / x.max) * 100}%` }} /></div></div>)}
        </Card>
        {list.map((o) => <Card key={o.lender}>
          <p className="flex items-center justify-between gap-2"><b className="flex items-center gap-2 text-xl"><Landmark className="text-ink" />{o.lender}</b><Tag>{t("demo")}</Tag></p>
          <p className="num mt-1 text-3xl font-bold text-ink">{fmt(o.emi)} <span className="text-lg text-soft">{t("forMonths", { n: o.months })}</span></p>
          <p className="text-soft">{t("yearly", { p: o.apr })} · {t("feeIs", { a: fmt(o.fee) })} · {t("youRepay", { a: fmt(o.total) })}</p>
          <Btn tone="ink" className="mt-2 w-full" onClick={() => setChosen(o)}>{t("choose")}</Btn>
        </Card>)}
        {requests.length > 0 && <Card><h3 className="mb-1 text-xl font-bold">{t("myRequests")}</h3>{requests.map((r) => <div key={r.id} className="ledger-row flex min-h-16 items-center gap-2"><span className="flex-1"><b>{r.lender}</b><span className="block text-base text-soft">{fmt(r.amount)} · {new Date(r.at).toLocaleDateString(lang === "hi" ? "hi-IN" : "en-IN", { day: "numeric", month: "short" })}</span></span>{r.status === "withdrawn" ? <Tag>{t("withdrawn")}</Tag> : <Btn onClick={() => void db.loans.update(r.id, { status: "withdrawn" })}>{t("withdraw")}</Btn>}</div>)}</Card>}
        <Card><Btn tone="gold" className="w-full" icon={<FileDown />} onClick={() => download(new Blob([statement(books, shop, Date.now())], { type: "text/html" }), `statement-${today}.html`)}>{t("getStatement")}</Btn><p className="mt-2 text-base text-soft">{t("statementNote")}</p></Card>
        <p className="text-base text-soft">{t("howReal")}</p>
      </div>
    </Sheet>
  );
}

"use client";
import { useEffect, useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { ChevronRight, Download, Inbox, Landmark, Lock, Play, QrCode, RotateCcw, Store, Trash2, TrendingUp, Upload, Volume2 } from "lucide-react";
import { db, patchSettings } from "@/lib/db";
import { periodRange, summarise } from "@/lib/engine";
import { makeBackup, restoreBackup } from "@/lib/ledger";
import { seedDemo } from "@/lib/seed";
import { checkPin, hashPin } from "@/lib/pin";
import { fmt } from "@/lib/money";
import { LANGS } from "@/i18n";
import type { Clip, Lang, LossReason } from "@/lib/types";
import { useApp, type Key } from "./ctx";
import { SalesChart, TopItems } from "./Extra";
import { Btn, Card, Chip, Empty, NumPad, Sheet, Tag } from "./ui";
import { AccountCard } from "./Account";
import { backupName, download } from "@/lib/files";

export function More() {
  const { t, status, settings: s, owner, open, ask, toast, say, lock, close } = useApp();
  const [pad, setPad] = useState<"pin" | "helperPin" | "demoPhone" | "code" | null>(null), [first, setFirst] = useState<string | null>(null), file = useRef<HTMLInputElement>(null);
  const refs = useLiveQuery(() => db.referrals.count(), []) ?? 0;
  async function pinDone(raw: string) {
    if (raw.length !== 4) return toast(t("newPin"));
    if (!first) return setFirst(raw);
    if (first !== raw) { setFirst(null); return toast(t("pinNoMatch")); }
    const other = pad === "pin" ? s.helperPin : s.pin;
    if (other && (await checkPin(raw, other))) { setFirst(null); return toast(t("samePin")); }
    await patchSettings({ [pad as "pin"]: await hashPin(raw) }); setPad(null); setFirst(null); toast(t("done"));
  }
  async function backup() {
    download(await makeBackup(), backupName());
    await patchSettings({ lastBackup: Date.now() }); toast(t("done"));
  }
  const nav = (I: typeof Inbox, label: string, go: () => void, tag?: string) => <button type="button" onClick={go} className="ledger-row flex min-h-16 w-full items-center gap-3 px-1 text-left font-bold"><I className="text-ink" /><span className="flex-1">{label}</span>{tag && <Tag>{tag}</Tag>}<ChevronRight className="text-soft" /></button>;
  const read = (title: Key, body: Key) => <Card key={title}><div className="flex items-center justify-between"><h3 className="text-xl font-bold">{t(title)}</h3><button type="button" onClick={() => say(t(body), true)} className="flex min-h-14 items-center gap-2 px-2 font-bold text-ink"><Volume2 />{t("listen")}</button></div><p>{t(body)}</p></Card>;
  return (
    <Sheet title={t("settings")}>
      <div className="space-y-4">
        <Card><h3 className="mb-2 text-xl font-bold">{t("language")}</h3><div className="flex gap-2">{(Object.keys(LANGS) as Lang[]).map((l) => <Chip key={l} on={s.lang === l} onClick={() => void patchSettings({ lang: l })}>{LANGS[l].langName}</Chip>)}</div></Card>
        {owner && <>
          <AccountCard />
          <Card className="py-1">{nav(TrendingUp, t("report"), () => open({ k: "report" }))}{nav(Landmark, t("loanTitle"), () => open({ k: "loan" }), t("demo"))}{nav(QrCode, t("upiTitle"), () => open({ k: "upi" }))}{nav(Inbox, t("outbox"), () => open({ k: "outbox" }), t("demo"))}</Card>
          {s.demo && <Card><h3 className="text-xl font-bold">{t("demoPhone")}</h3><button type="button" onClick={() => setPad("demoPhone")} className="num min-h-14 text-2xl font-bold underline decoration-dotted underline-offset-4">{s.demoPhone ?? t("addPhone")}</button></Card>}
          {status?.locked && <Btn className="w-full" onClick={() => setPad("code")}>{t("accessCode")}</Btn>}
          <Card><h3 className="text-xl font-bold">{t("plan")}</h3>
            <div className="mt-2 grid gap-3 sm:grid-cols-2">{(["free", "pro"] as const).map((p) => <div key={p} className={`rounded-xl border-2 p-3 ${s.plan === p ? "border-ink" : "border-rule"}`}><p className="text-xl font-bold">{t(p)}{p === "pro" && <span className="block text-base font-semibold text-soft">{t("proPrice")}</span>}</p><ul className="mt-1 list-disc pl-5 text-base">{t(p === "free" ? "freeList" : "proList").split("|").map((x) => <li key={x}>{x}</li>)}</ul></div>)}</div>
            <Btn tone={s.plan === "pro" ? "plain" : "gold"} className="mt-3 w-full" onClick={() => void patchSettings({ plan: s.plan === "pro" ? "free" : "pro", lastJobs: undefined })}>{t(s.plan === "pro" ? "backFree" : "tryPro")}</Btn><p className="mt-1 text-center text-base text-soft">{t("noPay")}</p></Card>
          <Card className="space-y-2"><h3 className="text-xl font-bold">{t("backup")}</h3><p>{t("lastBackup", { d: s.lastBackup ? new Date(s.lastBackup).toLocaleDateString("en-IN") : t("never") })}</p><div className="grid grid-cols-2 gap-2"><Btn tone="ink" icon={<Download />} onClick={() => void backup()}>{t("backup")}</Btn><Btn icon={<Upload />} onClick={() => file.current!.click()}>{t("restore")}</Btn></div><p className="text-base text-soft">{t("backupNote")}</p>
            <input ref={file} type="file" accept="application/json,.json" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) ask(t("restoreAsk"), () => void restoreBackup(f).then(() => toast(t("restored")), () => toast(t("badFile")))); }} /></Card>
          <Card className="space-y-2"><h3 className="text-xl font-bold">{t("pin")}</h3><p className="text-base text-soft">{t("pinNote")}</p><div className="grid grid-cols-2 gap-2"><Btn icon={<Lock size={20} />} onClick={() => { setFirst(null); setPad("pin"); }}>{t(s.pin ? "changePin" : "setPin")}</Btn>{s.pin && <Btn onClick={() => void patchSettings({ pin: undefined, helperPin: undefined })}>{t("removePin")}</Btn>}</div>
            <h3 className="pt-2 text-xl font-bold">{t("helper")} {s.plan !== "pro" && <Tag>{t("proOnly")}</Tag>}</h3><p className="text-base text-soft">{t("helperNote")}</p><Btn className="w-full" disabled={s.plan !== "pro"} onClick={() => { if (!s.pin) return toast(t("needOwnerPin")); setFirst(null); setPad("helperPin"); }}>{t(s.helperPin ? "changePin" : "setPin")}</Btn></Card>
        </>}
        {s.pin && <Btn tone="ink" className="w-full" icon={<Lock />} onClick={() => { close(); lock(); }}>{t("lockNow")}</Btn>}
        {read("privacy", "privacyText")}
        <Btn className="w-full" onClick={() => open({ k: "privacy" })}>{t("privacyMore")}</Btn>
        {read("terms", "termsText")}
        {owner && !s.account && <Card className="space-y-2"><p className="text-base text-soft">{t("referrals", { n: refs })}</p><Btn className="w-full" icon={<RotateCcw />} onClick={() => ask(t("resetAsk"), () => void seedDemo().then(() => patchSettings({ demo: true })).then(() => { close(); toast(t("done")); }))}>{t("resetDemo")}</Btn>
          {s.demo && <Btn className="w-full" icon={<Store />} onClick={() => ask(t("emptyAsk"), () => void Promise.all([db.skus, db.batches, db.txns, db.customers, db.distributors, db.clips, db.outbox, db.referrals, db.closings, db.loans].map((x) => x.clear())).then(() => patchSettings({ demo: false })).then(() => { close(); toast(t("done")); }))}>{t("startEmpty")}</Btn>}</Card>}
      </div>
      {pad && <NumPad key={pad + (first ? 2 : 1)} title={pad === "code" ? t("accessCode") : pad === "demoPhone" ? t("demoPhone") : t(first ? "again" : "newPin")} max={pad === "demoPhone" || pad === "code" ? 10 : 4} secret={pad !== "demoPhone"} digits onClose={() => setPad(null)} onOk={(_, raw) => { if (pad === "code") { localStorage.setItem("accessCode", raw); return location.reload(); } if (pad !== "demoPhone") return void pinDone(raw); if (raw.length !== 10) return toast(t("tryAgain")); void patchSettings({ demoPhone: raw }); setPad(null); }} />}
    </Sheet>
  );
}

export function Report() {
  const { t, books, settings, open } = useApp(), [p, setP] = useState<"today" | "week" | "month">("today");
  const s = summarise(books, ...periodRange(p, Date.now()));
  const row = (l: string, v: number, c = "") => <div className="ledger-row flex min-h-12 items-center justify-between"><span>{l}</span><b className={`num text-xl ${c}`}>{fmt(v)}</b></div>;
  return (
    <Sheet title={t("report")}><div className="space-y-4">
      <div className="grid grid-cols-3 gap-2 [&>button]:px-2">{(["today", "week", "month"] as const).map((x) => <Chip key={x} on={p === x} onClick={() => setP(x)}>{t(`p_${x}`)}</Chip>)}</div>
      <section className="ledger rounded-2xl py-2 pr-4">{row(t("salesL"), s.sales)}{row(t("cogsL"), -s.cogs)}{row(t("lossL"), -s.loss, "text-due")}{row(t("expensesL"), -s.expenses, "text-due")}{s.unknownCostSales > 0 && row(t("costUnknown"), -s.unknownCostSales, "text-soft")}<div className="flex items-baseline justify-between pt-3 pb-1"><b className="text-xl">{t("marginL")}</b><b className={`num text-4xl ${s.margin < 0 ? "text-due" : "text-got"}`}>{fmt(s.margin)}</b></div>{s.unknownCostSales > 0 && <p className="text-base text-soft">{t("a_unknown", { amt: fmt(s.unknownCostSales) })}</p>}</section>
      <SalesChart /><TopItems />
      {settings.plan === "pro" ? <section className="ledger rounded-2xl py-2 pr-4"><h3 className="text-xl font-bold">{t("lossL")}</h3>{(Object.keys(s.byReason) as LossReason[]).map((r) => <div key={r}>{row(t(`r_${r}` as Key), s.byReason[r], s.byReason[r] ? "text-due" : "")}</div>)}</section>
        : <Card><p className="mb-2 font-bold">{t("proList").split("|")[0]} <Tag>{t("proOnly")}</Tag></p><Btn tone="gold" className="w-full" onClick={() => open({ k: "more" })}>{t("tryPro")}</Btn></Card>}
    </div></Sheet>
  );
}
export function Outbox() {
  const { t } = useApp(), list = useLiveQuery(() => db.outbox.orderBy("at").reverse().toArray(), []) ?? [];
  return <Sheet title={t("outbox")}><p className="mb-3 rounded-xl bg-gold p-3 font-bold text-ink-deep">{t("simulated")}</p>{!list.length && <Empty>{t("outboxEmpty")}</Empty>}<div className="space-y-2">{list.map((m) => <Card key={m.id}><p className="flex justify-between gap-2"><b>{m.to || t("you")}</b><span className="text-base text-soft">{new Date(m.at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</span></p><p>{m.text}</p></Card>)}</div></Sheet>;
}
function PlayClip({ c }: { c: Clip }) {
  const { t } = useApp(), a = useRef<HTMLAudioElement>(null), [url, setUrl] = useState("");
  useEffect(() => { const u = URL.createObjectURL(c.audio); setUrl(u); return () => URL.revokeObjectURL(u); }, [c.audio]);
  return <>{url && <audio ref={a} src={url} />}<Btn className="flex-1" icon={<Play />} onClick={() => void a.current?.play()}>{t("play")}</Btn></>;
}
export function Pending() {
  const { t, clips, open, status, lang, ask } = useApp();
  return <Sheet title={t("pendingTitle")}>{status && !status.sarvam && clips.length > 0 && <p className="mb-3 rounded-xl bg-gold p-3 font-bold text-ink-deep">{t("needsKey")}</p>}{!clips.length && <Empty>{t("noPending")}</Empty>}<div className="space-y-2">{clips.map((c) => <Card key={c.id}><p className="flex justify-between gap-2"><b>{t("spokenAt", { t: new Date(c.at).toLocaleTimeString(lang === "hi" ? "hi-IN" : "en-IN", { hour: "numeric", minute: "2-digit" }) })}</b><Tag tone={c.status === "ready" ? "got" : "ink"}>{t(`st_${c.status}`)}</Tag></p>{c.text && <p className="my-1">“{c.text}”</p>}{c.status === "ready" && !c.draft && <p className="font-bold text-due">{t("notClear")}</p>}<div className="mt-2 flex gap-2"><PlayClip c={c} /><Btn aria-label={t("del")} icon={<Trash2 size={20} />} onClick={() => ask(t("del") + "?", () => void db.clips.delete(c.id))}>{t("del")}</Btn>{c.draft && <Btn tone="got" className="flex-1" onClick={() => open({ k: "confirm", draft: c.draft!, clipId: c.id })}>{t("check")}</Btn>}</div></Card>)}</div></Sheet>;
}

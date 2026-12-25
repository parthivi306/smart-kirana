"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { BookUser, House, Lock as LockIcon, LogIn, Menu, MessageCircleQuestion, Mic as MicIcon, Package, ShieldCheck, Undo2, UserPlus, Volume2, VolumeX, Wallet, WifiOff } from "lucide-react";
import { db, DEFAULTS, patchSettings } from "@/lib/db";
import { buildDraft, summarise } from "@/lib/engine";
import { loadBooks, runDueJobs, undo } from "@/lib/ledger";
import { answer, custName, skuName } from "@/lib/answers";
import { checkPin } from "@/lib/pin";
import { seedDemo } from "@/lib/seed";
import { dayKey, fmt } from "@/lib/money";
import { codeHeader, parse, speak, transcribe, type Status } from "@/lib/voice";
import { LANGS, makeT } from "@/i18n";
import type { Actor, Lang, Settings } from "@/lib/types";
import { AppCtx, useApp as ctxHook, type Ctx, type Sheet as SheetT, type Tab } from "./ctx";
import { Btn, NumPad, Tag } from "./ui";
import { MicDock } from "./Mic";
import { Home } from "./Home";
import { CustomerSheet, Khata } from "./Khata";
import { SkuSheet, Stock, SupplierSheet } from "./Stock";
import { Ask } from "./Ask";
import { Confirm } from "./Confirm";
import { TapEntry } from "./TapEntry";
import { Snap } from "./Snap";
import { DayClose, History, Orders, SupplierKhata, Suppliers, TxnSheet } from "./Extra";
import { More, Outbox, Pending, Report } from "./More";
import { Account } from "./Account";
import { Loan } from "./Loan";
import { Upi } from "./Upi";
import { Privacy } from "./Privacy";
import { syncNow } from "@/lib/sync";

const IDLE_LOCK = 5 * 60_000;
export default function App() {
  const settings = useLiveQuery(async () => ({ ...DEFAULTS, ...(await db.settings.get("main")) }) as Settings, []);
  const books = useLiveQuery(loadBooks, []), distRows = useLiveQuery(() => db.distributors.toArray(), []), dists = distRows ?? [];
  const extra = useLiveQuery(async () => [await db.closings.count(), await db.loans.toArray()], []);
  const clips = useLiveQuery(() => db.clips.orderBy("at").toArray(), []) ?? [];
  const [tab, setTab] = useState<Tab>("home"), [sheet, setSheet] = useState<SheetT | null>(null), [actor, setActor] = useState<Actor | null>(null);
  const [wide, setWide] = useState(false);
  useEffect(() => { const m = matchMedia("(min-width: 1024px)"), f = () => setWide(m.matches); f(); m.addEventListener("change", f); return () => m.removeEventListener("change", f); }, []);
  const [status, setStatus] = useState<Status>(null), [net, setNet] = useState(true), [msg, setMsg] = useState<{ text: string; undoId?: string } | null>(null);
  const [q, setQ] = useState<{ text: string; yes: () => void } | null>(null), [answers, setAnswers] = useState<Ctx["answers"]>([]);
  const lang = settings?.lang ?? "hi", t = useMemo(() => makeT(lang), [lang]), today = dayKey(Date.now());

  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  // The phone's status bar matches the screen: navy on the welcome and lock screens, light inside.
  const dark = !!settings && (!settings.onboarded || (!!settings.pin && actor === null));
  useEffect(() => { document.querySelector("meta[name=theme-color]")?.setAttribute("content", dark ? "#1b2a6b" : "#f2f4fb"); }, [dark]);
  // Are we online, and which keys does the server have?
  useEffect(() => {
    const check = () => { setNet(navigator.onLine); if (navigator.onLine) fetch("/api/status", { headers: codeHeader() }).then((r) => r.json()).then(setStatus).catch(() => setNet(false)); };
    check(); window.addEventListener("online", check); window.addEventListener("offline", check);
    void navigator.storage?.persist?.();
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") void navigator.serviceWorker.register("/sw.js");
    return () => { window.removeEventListener("online", check); window.removeEventListener("offline", check); };
  }, []);
  // The phone's Back button closes the open sheet instead of leaving the app.
  const shown = useRef(false);
  const open = useCallback((s: SheetT) => { if (!shown.current) { history.pushState({ sheet: 1 }, ""); shown.current = true; } setMsg(null); setSheet(s); }, []);
  const close = useCallback(() => { setSheet(null); if (shown.current) { shown.current = false; history.back(); } }, []);
  useEffect(() => { const f = () => { shown.current = false; setSheet(null); }; window.addEventListener("popstate", f); return () => window.removeEventListener("popstate", f); }, []);
  useEffect(() => { if (!msg) return; const id = setTimeout(() => setMsg(null), msg.undoId ? 6000 : 4000); return () => clearTimeout(id); }, [msg]);

  // Lock after five idle minutes, when a PIN is set
  const locked = !!settings?.pin && actor === null, lock = useCallback(() => setActor(null), []);
  useEffect(() => {
    if (!settings?.pin || actor === null) return;
    let last = Date.now(); const touch = () => (last = Date.now()), id = setInterval(() => Date.now() - last > IDLE_LOCK && lock(), 5000);
    const vis = () => { if (!document.hidden && Date.now() - last > IDLE_LOCK) lock(); };
    window.addEventListener("pointerdown", touch); document.addEventListener("visibilitychange", vis);
    return () => { clearInterval(id); window.removeEventListener("pointerdown", touch); document.removeEventListener("visibilitychange", vis); };
  }, [settings?.pin, actor, lock]);
  const owner = settings?.pin ? actor === "owner" : true;

  // Clips spoken without network: read them one by one, oldest first
  const working = useRef(false);
  useEffect(() => {
    if (!net || !status?.sarvam || !books || working.current) return;
    const c = clips.find((x) => x.status === "queued" || x.status === "working" || (x.status === "failed" && x.tries < 5));
    if (!c) return;
    working.current = true;
    void (async () => {
      try {
        if (c.tries) await new Promise((r) => setTimeout(r, 3000 * c.tries));
        const text = c.text ?? (await transcribe(c.audio)), { result } = await parse(text), d = buildDraft(result, text, books, "voice", c.at, c.prices);
        working.current = false;
        await db.clips.update(c.id, { status: "ready", text, draft: d ? { ...d, id: c.id } : undefined });
      } catch { working.current = false; await db.clips.update(c.id, { status: "failed", tries: c.tries + 1 }); }
    })();
  }, [net, status, clips, books]);

  // Signed in: copy changes to the account shortly after they are made, when the app is opened and every minute.
  const signedIn = !!settings?.account && !settings.account.expired;
  useEffect(() => {
    if (!signedIn || !net) return;
    const id = setTimeout(() => void syncNow(), 1200);
    return () => clearTimeout(id);
  }, [signedIn, net, books, distRows, extra]);
  useEffect(() => {
    if (!signedIn || !net) return;
    const tick = () => { if (!document.hidden) void syncNow(); }, id = setInterval(tick, 60_000);
    document.addEventListener("visibilitychange", tick);
    return () => { clearInterval(id); document.removeEventListener("visibilitychange", tick); };
  }, [signedIn, net]);

  const ready = !!settings?.onboarded && !!books;
  useEffect(() => {
    if (!ready || settings!.plan !== "pro" || settings!.lastJobs === today) return;
    const s = summarise(books!, today, today);
    void runDueJobs(today, t("summaryMsg", { total: fmt(s.sales), cash: fmt(s.cash), upi: fmt(s.upi), udhaar: fmt(s.udhaar) }), (c, a) => makeT(c.lang)("remindText", { name: custName(c, c.lang), amt: fmt(a) }));
  }, [ready, settings, books, today, t]);

  if (!settings || !books) return <main className="app-bg grid min-h-dvh place-items-center"><p className="font-display flex flex-col items-center gap-3 text-2xl font-bold text-ink"><img src="/icon.svg" alt="" className="size-20 rounded-3xl" />Smart Kirana</p></main>;
  const toast: Ctx["toast"] = (text, undoId) => setMsg({ text, undoId });
  const say: Ctx["say"] = (x, force) => { if (force || settings.voiceOn) speak(x, lang); };
  const ctx: Ctx = {
    t, lang, books, dists, settings, actor: owner ? "owner" : "helper", owner, status, online: net, wide, today, clips, open, close, toast, say, lock, answers, go: setTab,
    ask: (text, yes) => setQ({ text, yes }), sku: (s) => skuName(s, lang), cust: (c) => custName(c, lang),
    async handleText(text) {
      try {
        const { result } = await parse(text);
        if (result.intent === "question") {
          const a = answer(result, books, t, lang, owner);
          setAnswers((o) => [...o, { q: text, a }]); setTab("ask");
          say(a); return;
        }
        const d = buildDraft(result, text, books, "voice");
        if (d) open({ k: "confirm", draft: d }); else toast(`“${text}” · ${t("notClear")}`);
      } catch (e) { console.error(e); toast(t("tryAgain")); }
    },
  };
  const tabs = [["home", House], ["khata", BookUser], ["stock", Package], ["ask", MessageCircleQuestion]] as const;
  return (
    <AppCtx value={ctx}>
      {!settings.onboarded ? <Welcome /> : locked ? <LockScreen onOpen={setActor} /> : <div className="app-bg flex h-dvh">
        {wide && <aside className="flex w-64 shrink-0 flex-col gap-1 overflow-y-auto bg-gradient-to-b from-ink to-ink-deep p-4 text-white">
          <div className="mb-4 flex items-center gap-3 px-2"><img src="/icon.svg" alt="" className="size-12 rounded-xl border border-white/20" /><p className="leading-tight"><b className="font-display text-xl">Smart Kirana</b><span className="block text-base text-white/75">{t("tagline")}</span></p></div>
          <nav className="space-y-1">{tabs.map(([k, I]) => <button key={k} type="button" aria-current={tab === k ? "page" : undefined} onClick={() => setTab(k)} className={`flex min-h-14 w-full items-center gap-3 rounded-xl px-4 text-lg font-bold ${tab === k ? "bg-white text-ink" : "text-white"}`}><I />{t(k)}</button>)}</nav>
          <MicDock />
        </aside>}
        <div className="flex min-w-0 flex-1 flex-col">
          <header className={`flex items-center gap-2 text-ink ${wide ? "border-b border-rule bg-white px-8 py-2" : "px-3 pb-1"}`} style={{ paddingTop: "max(0.5rem, env(safe-area-inset-top))" }}>
            <h1 className={`flex min-w-0 flex-1 items-center gap-2 pl-1 font-bold ${wide ? "text-2xl" : "text-xl"}`}><span className="truncate">{tab === "home" ? settings.shopName ?? t("shop") : t(tab)}</span>{settings.demo && tab === "home" && <span className="shrink-0"><Tag>{t("demo")}</Tag></span>}{!owner && <Tag>{t("helperMode")}</Tag>}</h1>
            <div className="soft flex shrink-0 items-center rounded-2xl bg-white">
            <button type="button" onClick={() => void patchSettings({ lang: lang === "hi" ? "en" : "hi" })} className="min-h-14 px-3 text-base font-bold">{t("otherLang")}</button>
            <button type="button" aria-pressed={settings.voiceOn} aria-label={t(settings.voiceOn ? "voiceOn" : "voiceOff")} onClick={() => { speechSynthesis?.cancel(); void patchSettings({ voiceOn: !settings.voiceOn }); }} className="grid size-14 place-items-center">{settings.voiceOn ? <Volume2 /> : <VolumeX />}</button>
            <button type="button" onClick={() => open({ k: "more" })} className="flex min-h-14 w-14 flex-col items-center justify-center text-base leading-tight font-bold"><Menu />{t("more")}</button>
            </div>
          </header>
          <main className="flex-1 overflow-y-auto p-4 pb-16 lg:p-8"><div className="mx-auto max-w-6xl">{tab === "home" ? <Home /> : tab === "khata" ? <Khata /> : tab === "stock" ? <Stock /> : <Ask />}</div></main>
          {!wide && (tab === "home" || tab === "ask") && <MicDock />}
          {!wide && <nav className={`grid grid-cols-4 bg-white ${tab === "home" || tab === "ask" ? "" : "lift"}`} style={{ paddingBottom: "env(safe-area-inset-bottom)" }}>
            {tabs.map(([k, I]) => <button key={k} type="button" aria-current={tab === k ? "page" : undefined} onClick={() => setTab(k)} className={`flex min-h-16 flex-col items-center justify-center gap-0.5 text-base font-bold ${tab === k ? "text-ink" : "text-soft"}`}><span className={`grid h-8 w-14 place-items-center rounded-full ${tab === k ? "sheen bg-ink text-white" : ""}`}><I size={22} /></span>{t(k)}</button>)}
          </nav>}
        </div>
      </div>}
      {sheet && !(settings.onboarded && locked) && <div key={sheet.k + ("id" in sheet ? sheet.id : "") + ("draft" in sheet ? sheet.draft.id : "")}>{sheet.k === "confirm" ? <Confirm draft={sheet.draft} clipId={sheet.clipId} sample={sheet.sample} /> : sheet.k === "tap" ? <TapEntry kind={sheet.kind} skuId={sheet.skuId} /> : sheet.k === "snap" ? <Snap /> : sheet.k === "pending" ? <Pending /> : sheet.k === "customer" ? <CustomerSheet id={sheet.id} /> : sheet.k === "sku" ? <SkuSheet id={sheet.id} /> : sheet.k === "supplier" ? <SupplierSheet id={sheet.id} /> : sheet.k === "txn" ? <TxnSheet id={sheet.id} /> : sheet.k === "history" ? <History /> : sheet.k === "dayclose" ? <DayClose /> : sheet.k === "orders" ? <Orders /> : sheet.k === "suppliers" ? <Suppliers /> : sheet.k === "supplierkhata" ? <SupplierKhata id={sheet.id} /> : sheet.k === "report" ? <Report /> : sheet.k === "outbox" ? <Outbox /> : sheet.k === "privacy" ? <Privacy /> : sheet.k === "account" ? <Account start={sheet.start} /> : sheet.k === "loan" ? <Loan /> : sheet.k === "upi" ? <Upi amount={sheet.amount} customerId={sheet.customerId} /> : <More />}</div>}
      {q && <div role="alertdialog" aria-modal="true" className="fixed inset-0 z-50 flex items-end justify-center bg-ink-deep/60 sm:items-center"><div className="pad-in w-full max-w-xl rounded-t-3xl bg-white p-5 sm:rounded-3xl"><p className="mb-4 text-xl font-bold">{q.text}</p><div className="flex gap-2"><Btn className="flex-1" onClick={() => setQ(null)}>{t("cancel")}</Btn><Btn tone="due" className="flex-1" onClick={() => { const y = q.yes; setQ(null); y(); }}>{t("ok")}</Btn></div></div></div>}
      {msg && <div role="status" className="toast-in soft fixed inset-x-3 top-18 z-[60] mx-auto flex max-w-lg items-center gap-3 rounded-2xl bg-ink-deep px-4 py-2 text-lg font-bold text-white"><span className="flex-1 py-1">{msg.text}</span>{msg.undoId && owner && <button type="button" onClick={() => { const id = msg.undoId!; setMsg(null); void undo(id, "owner").then(() => toast(t("undone"))); }} className="flex min-h-12 items-center gap-1 rounded-lg bg-white px-3 text-ink"><Undo2 size={20} />{t("undo")}</button>}</div>}
    </AppCtx>
  );
}

function Welcome() {
  const { t, lang, say, open, status } = ctxHook(), [busy, setBusy] = useState(false);
  async function begin(sample: boolean) {
    setBusy(true);
    if (sample && !(await db.skus.count())) await seedDemo();
    await patchSettings({ onboarded: true, demo: sample });
  }
  return (
    <main className="hero min-h-dvh text-white"><div className="mx-auto flex min-h-dvh max-w-xl flex-col gap-4 p-5 lg:max-w-2xl lg:justify-center">
      <div className="flex items-center gap-3"><img src="/icon.svg" alt="" className="size-14 rounded-2xl border border-white/20" /><b className="font-display flex-1 text-2xl">Smart Kirana</b>
        {(Object.keys(LANGS) as Lang[]).map((l) => <button key={l} type="button" aria-pressed={lang === l} onClick={() => void patchSettings({ lang: l })} className={`min-h-14 rounded-full px-4 text-lg font-bold ${lang === l ? "sheen bg-gold text-ink-deep" : "border border-white/35 bg-white/10"}`}>{LANGS[l].langName}</button>)}</div>
      <h1 className="pt-4 text-5xl font-bold">{t("yours")}</h1>
      <ul className="space-y-2.5">{t("welcomePoints").split("|").map((x, i) => { const I = [MicIcon, ShieldCheck, WifiOff, Wallet][i % 4]; return <li key={x} className="flex items-center gap-3 leading-snug"><span className="grid size-12 shrink-0 place-items-center rounded-2xl border border-white/15 bg-white/10 text-gold"><I size={24} /></span>{x}</li>; })}</ul>
      <Btn tone="gold" className="mt-2 w-full min-h-18 text-2xl" disabled={busy} onClick={() => void begin(true)}>{t("start")}</Btn>
      {status?.accounts !== false && <div className="grid grid-cols-2 gap-2"><Btn tone="glass" icon={<UserPlus />} onClick={() => open({ k: "account", start: "signup" })}>{t("signUp")}</Btn><Btn tone="glass" icon={<LogIn />} onClick={() => open({ k: "account", start: "signin" })}>{t("signIn")}</Btn></div>}
      <button type="button" disabled={busy} onClick={() => void begin(false)} className="min-h-14 text-lg font-bold underline underline-offset-4">{t("noAccountStart")}</button>
      <div className="rounded-3xl border border-white/12 bg-white/8 p-4"><p className="text-base text-white/90">{t("privacyText")}</p><button type="button" onClick={() => say(t("privacyText"), true)} className="flex min-h-14 items-center gap-2 text-lg font-bold"><Volume2 />{t("voiceTest")}</button><button type="button" onClick={() => open({ k: "privacy" })} className="min-h-14 text-left text-lg font-bold underline underline-offset-4">{t("privacyMore")}</button></div>
    </div></main>
  );
}
function LockScreen({ onOpen }: { onOpen: (a: Actor) => void }) {
  const { t, settings } = ctxHook(), [err, setErr] = useState(""), [n, setN] = useState(0), [until, setUntil] = useState(() => Number(localStorage.getItem("lockUntil") ?? 0)), [, tick] = useState(0);
  const wait = Math.ceil((until - Date.now()) / 1000);
  useEffect(() => { if (wait <= 0) return; const id = setTimeout(() => tick((x) => x + 1), 500); return () => clearTimeout(id); });
  async function tryPin(raw: string) {
    if (settings.pin && (await checkPin(raw, settings.pin))) { localStorage.removeItem("lockTries"); return onOpen("owner"); }
    if (settings.plan === "pro" && settings.helperPin && (await checkPin(raw, settings.helperPin))) { localStorage.removeItem("lockTries"); return onOpen("helper"); }
    const tries = Number(localStorage.getItem("lockTries") ?? 0) + 1; localStorage.setItem("lockTries", String(tries)); setErr(t("wrongPin")); setN((x) => x + 1);
    if (tries >= 3) { const u = Date.now() + Math.min(300, 15 * 2 ** (tries - 3)) * 1000; localStorage.setItem("lockUntil", String(u)); setUntil(u); }
  }
  return <main className="hero grid min-h-dvh place-items-center pb-96 text-white"><LockIcon size={64} />{wait > 0 ? <p role="status" className="text-2xl font-bold">{t("waitSec", { n: wait })}</p> : <NumPad key={n} title={t("enterPin")} max={4} secret note={err} onOk={(_, raw) => void tryPin(raw)} />}</main>;
}

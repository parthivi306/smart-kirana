"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, Delete, Mic, Search } from "lucide-react";
import { hasWebSpeech, recordClip, transcribe, voiceError, webSpeech, type Session } from "@/lib/voice";
import { useApp } from "./ctx";

type Tone = "ink" | "got" | "due" | "gold" | "plain" | "glass";
const TONE: Record<Tone, string> = {
  ink: "sheen bg-ink text-white active:bg-ink-deep", got: "sheen bg-got text-white active:brightness-90", due: "sheen bg-due text-white active:brightness-90",
  gold: "sheen bg-gold text-ink-deep active:bg-gold-deep", plain: "bg-white text-ink border-2 border-rule active:bg-desk", glass: "border border-white/30 bg-white/10 text-white active:bg-white/20",
};
export function Btn({ tone = "plain", icon, children, className = "", ...p }: { tone?: Tone; icon?: ReactNode } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" {...p} className={`flex min-h-14 items-center justify-center gap-2 rounded-2xl px-4 py-2 text-center font-bold leading-tight disabled:opacity-45 ${TONE[tone]} ${className}`}>{icon}<span>{children}</span></button>;
}
export function Chip({ on, children, ...p }: { on?: boolean } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" aria-pressed={on} {...p} className={`min-h-14 shrink-0 rounded-full border-2 px-5 font-bold leading-tight ${on ? "sheen border-ink bg-ink text-white" : "border-rule bg-white text-ink"}`}>{children}</button>;
}
const topDialog = () => [...document.querySelectorAll("[role=dialog],[role=alertdialog]")].at(-1);
/** Full screen on a phone, a side panel on a laptop. */
export function Sheet({ title, children, footer, onClose, nested }: { title: ReactNode; children: ReactNode; footer?: ReactNode; onClose?: () => void; nested?: boolean }) {
  const { t, close } = useApp(), ref = useRef<HTMLDivElement>(null), shut = onClose ?? close, cb = useRef(shut);
  useEffect(() => { cb.current = shut; });
  useEffect(() => {
    ref.current?.focus();
    const key = (e: KeyboardEvent) => { if (e.key === "Escape" && topDialog() === ref.current) cb.current(); };
    window.addEventListener("keydown", key); return () => window.removeEventListener("keydown", key);
  }, []);
  return (
    <div className={`fixed inset-0 flex justify-end lg:bg-ink-deep/50 ${nested ? "z-40" : "z-30"}`} onClick={(e) => e.target === e.currentTarget && shut()}>
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" className="sheet-in app-bg flex h-full w-full flex-col outline-none lg:w-[600px]">
        <header className="flex items-center gap-1 border-b border-rule bg-white pr-4 text-ink" style={{ paddingTop: "env(safe-area-inset-top)" }}>
          <button type="button" onClick={shut} aria-label={t("close")} className="grid size-14 shrink-0 place-items-center"><ArrowLeft /></button>
          <h2 className="text-xl font-bold">{title}</h2>
        </header>
        <div className="flex-1 overflow-y-auto p-4 lg:p-6">{children}</div>
        {footer && <footer className="lift border-t border-rule bg-white p-3 lg:px-6" style={{ paddingBottom: "max(0.75rem, env(safe-area-inset-bottom))" }}>{footer}</footer>}
      </div>
    </div>
  );
}
/** Tap once, say a name, done. Typing is there for a laptop, never required. */
export function useSay(onText: (s: string) => void) {
  const { t, lang, status, online, toast } = useApp(), [on, setOn] = useState(false), ses = useRef<Promise<Session> | null>(null), timer = useRef(0);
  useEffect(() => () => { clearTimeout(timer.current); void ses.current?.then((x) => x.cancel()).catch(() => {}); }, []);
  async function stop() {
    clearTimeout(timer.current);
    const cur = ses.current; if (!cur) return; ses.current = null;
    try { const h = await (await cur).stop(), text = (h.clip ? await transcribe(h.clip) : h.text ?? "").replace(/[।.?!]+$/, "").trim(); if (text) onText(text); else toast(t("heardNothing")); }
    catch (e) { toast(t(voiceError(e))); } finally { setOn(false); }
  }
  function toggle() {
    if (on) return void stop();
    if (!online || (!status?.sarvam && !hasWebSpeech())) return toast(t(online ? "noSpeech" : "tryAgain"));
    setOn(true); ses.current = status?.sarvam ? recordClip() : webSpeech(lang, { onPartial: () => { clearTimeout(timer.current); timer.current = window.setTimeout(() => void stop(), 1300); }, onFail: () => void stop() });
    ses.current.catch(() => { ses.current = null; setOn(false); toast(t("noMic")); });
    timer.current = window.setTimeout(() => void stop(), 6000);
  }
  return { on, toggle };
}
export function SayName({ onName, label }: { onName: (s: string) => void; label: string }) {
  const { t } = useApp(), [v, setV] = useState(""), say = useSay(setV), done = () => { const n = v.trim(); if (n) { onName(n); setV(""); } };
  return (
    <form className="soft rounded-2xl bg-white p-3" onSubmit={(e) => { e.preventDefault(); done(); }}>
      <p className="mb-2 font-bold">{label}</p>
      <div className="flex gap-2">
        <button type="button" onClick={say.toggle} aria-label={t("sayName")} className={`grid size-14 shrink-0 place-items-center rounded-xl ${say.on ? "bg-due text-white" : "bg-gold text-ink-deep"}`}><Mic /></button>
        <input value={v} onChange={(e) => setV(e.target.value)} maxLength={40} aria-label={label} placeholder={say.on ? t("listening") : `${t("sayName")}, ${t("orType")}`} className="min-h-14 min-w-0 flex-1 rounded-xl border-2 border-rule px-3 text-lg placeholder:text-soft" />
        <Btn type="submit" tone="ink" disabled={!v.trim()}>{t("add")}</Btn>
      </div>
    </form>
  );
}
export function SearchBox({ value, onChange }: { value: string; onChange: (s: string) => void }) {
  const { t } = useApp(), say = useSay(onChange);
  return (
    <div className="flex min-h-14 items-center rounded-xl border-2 border-rule bg-white pl-3 focus-within:border-ink">
      <Search className="shrink-0 text-soft" /><input type="search" value={value} onChange={(e) => onChange(e.target.value)} aria-label={t("search")} placeholder={say.on ? t("listening") : t("search")} className="min-h-13 min-w-0 flex-1 bg-transparent px-3 text-lg outline-none placeholder:text-soft" />
      <button type="button" onClick={say.toggle} aria-label={`${t("search")}: ${t("sayName")}`} className={`grid size-13 shrink-0 place-items-center rounded-lg ${say.on ? "bg-due text-white" : "text-ink"}`}><Mic /></button>
    </div>
  );
}
export function Stepper({ text, onStep }: { text: string; onStep: (n: 1 | -1) => void }) {
  return <div className="flex shrink-0 items-center gap-1"><button type="button" aria-label="−" onClick={() => onStep(-1)} className="grid size-14 place-items-center rounded-xl bg-desk text-2xl font-bold text-ink">−</button><b className="num min-w-16 text-center">{text}</b><button type="button" aria-label="+" onClick={() => onStep(1)} className="grid size-14 place-items-center rounded-xl bg-desk text-2xl font-bold text-ink">+</button></div>;
}
export function Card({ children, className = "" }: { children: ReactNode; className?: string }) { return <section className={`soft rounded-3xl bg-white p-4 ${className}`}>{children}</section>; }
export function Empty({ children }: { children: ReactNode }) { return <p className="soft rounded-3xl bg-white p-6 text-center text-soft">{children}</p>; }
export function Tag({ children, tone = "gold" }: { children: ReactNode; tone?: "gold" | "due" | "got" | "ink" }) {
  const c = { gold: "bg-gold text-ink-deep", due: "bg-due-bg text-due", got: "bg-got-bg text-got", ink: "bg-desk text-ink" }[tone];
  return <span className={`inline-block rounded-md px-2 py-0.5 text-base font-bold ${c}`}>{children}</span>;
}

/** Big number pad over everything. Units let him switch between kg and grams. */
/** digits: a phone number or code, so no dot and zeros are kept. zero: nothing is a valid answer. */
export function NumPad({ title, units, start = "", max = 7, secret, digits, zero, note, onOk, onClose }: {
  title: string; units?: { label: string; factor: number }[]; start?: string; max?: number; secret?: boolean; digits?: boolean; zero?: boolean; note?: ReactNode; onOk: (n: number, raw: string) => void; onClose?: () => void;
}) {
  const { t } = useApp();
  const [v, setV] = useState(start), [u, setU] = useState(0), [fresh, setFresh] = useState(true);
  const code = secret || digits;
  const press = (k: string) => { setFresh(false); setV((o) => { const c = fresh ? "" : o; if (k === "." && (c.includes(".") || code)) return c; return c.length >= max ? c : (c === "0" && k !== "." && !code ? "" : c) + k; }); };
  const n = Number(v || 0) * (units?.[u].factor ?? 1);
  const valid = !!v && (code || zero || n > 0);
  const okay = () => { if (valid) onOk(n, v); };
  // A laptop keyboard works too
  const keys = useRef<(e: KeyboardEvent) => void>(() => {}), box = useRef<HTMLDivElement>(null);
  useEffect(() => { keys.current = (e) => { if (topDialog() !== box.current) return; if (/^[0-9.]$/.test(e.key)) press(e.key); else if (e.key === "Backspace") { setFresh(false); setV((o) => o.slice(0, -1)); } else if (e.key === "Enter") okay(); else if (e.key === "Escape") onClose?.(); else return; e.preventDefault(); e.stopPropagation(); }; });
  useEffect(() => { const f = (e: KeyboardEvent) => keys.current(e); window.addEventListener("keydown", f, true); return () => window.removeEventListener("keydown", f, true); }, []);
  return (
    <div ref={box} role="dialog" aria-modal="true" aria-label={title} className="fixed inset-0 z-50 flex items-end justify-center bg-ink-deep/60 lg:items-center" onClick={onClose}>
      <div className="pad-in w-full max-w-xl rounded-t-3xl bg-white p-4 text-text lg:max-w-sm lg:rounded-3xl" onClick={(e) => e.stopPropagation()} style={{ paddingBottom: "max(1rem, env(safe-area-inset-bottom))" }}>
        <h3 className="text-xl font-bold">{title}</h3>
        {note && <div className="mt-1 text-soft">{note}</div>}
        <output className="num my-2 block min-h-14 rounded-xl bg-desk px-4 text-right text-4xl font-bold leading-[56px]">{secret ? "●".repeat(v.length) : v || "0"}</output>
        {units && units.length > 1 && <div className="mb-2 flex gap-2">{units.map((x, i) => <Chip key={x.label} on={u === i} onClick={() => setU(i)}>{x.label}</Chip>)}</div>}
        <div className="grid grid-cols-3 gap-2">
          {["1", "2", "3", "4", "5", "6", "7", "8", "9", code ? "" : ".", "0"].map((k, i) => k ? <button key={i} type="button" onClick={() => press(k)} className="num min-h-15 rounded-2xl bg-desk text-3xl font-bold text-ink active:bg-rule">{k}</button> : <span key={i} />)}
          <button type="button" aria-label={t("del")} onClick={() => { setFresh(false); setV((o) => o.slice(0, -1)); }} className="grid min-h-15 place-items-center rounded-2xl bg-desk text-ink active:bg-rule"><Delete /></button>
        </div>
        <div className="mt-3 flex gap-2">
          {onClose && <Btn className="flex-1" onClick={onClose}>{t("cancel")}</Btn>}
          <Btn tone="ink" className="flex-[2]" disabled={!valid} onClick={okay}>{t("ok")}</Btn>
        </div>
      </div>
    </div>
  );
}

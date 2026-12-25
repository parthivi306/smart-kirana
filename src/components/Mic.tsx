"use client";
import { useEffect, useRef, useState } from "react";
import { Camera, LayoutGrid, Mic as MicIcon } from "lucide-react";
import { db } from "@/lib/db";
import { newId } from "@/lib/engine";
import { hasWebSpeech, MAX_MS, recordClip, transcribe, webSpeech, type Heard, type Session } from "@/lib/voice";
import { useApp } from "./ctx";

type Phase = "idle" | "on" | "busy";
export function MicDock() {
  const { t, lang, status, online, wide, books, toast, handleText, open } = useApp();
  const [phase, setPhase] = useState<Phase>("idle"), [partial, setPartial] = useState(""), [sticky, setSticky] = useState(false);
  const ses = useRef<Promise<Session> | null>(null), downAt = useRef(0), timer = useRef(0), ph = useRef<Phase>("idle");
  const set = (p: Phase) => { ph.current = p; setPhase(p); };
  useEffect(() => () => { clearTimeout(timer.current); void ses.current?.then((s) => s.cancel()).catch(() => {}); }, []);

  async function keep(clip: Blob) {
    if (clip.size < 1500) return toast(t("heardNothing"));
    await db.clips.add({ id: newId(), audio: clip, at: downAt.current, prices: Object.fromEntries(books.skus.map((s) => [s.id, s.price])), status: "queued", tries: 0 });
    toast(t("saveOffline"));
  }
  function start() {
    if (ph.current !== "idle") return;
    const live = online && !status?.sarvam;
    if (live && !hasWebSpeech()) return toast(t("noSpeech"));
    if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
    downAt.current = Date.now(); setPartial(""); setSticky(false); set("on"); navigator.vibrate?.(20);
    ses.current = live ? webSpeech(lang, setPartial) : recordClip();
    ses.current.catch(() => { if (ph.current === "on") { set("idle"); toast(t("noMic")); } });
    timer.current = window.setTimeout(finish, MAX_MS);
  }
  async function finish() {
    if (ph.current !== "on") return;
    clearTimeout(timer.current); set("busy"); setSticky(false);
    let heard: Heard = {};
    try {
      heard = await (await ses.current!).stop();
      if (heard.clip && !online) { await keep(heard.clip); return; }
      if (heard.clip && heard.clip.size < 1500) { toast(t("heardNothing")); return; }
      const text = (heard.clip ? await transcribe(heard.clip) : heard.text ?? "").trim();
      if (!text) toast(t("heardNothing")); else await handleText(text);
    } catch (e) {
      // The clip is never lost: if the service fails, it goes to the waiting list.
      if (heard.clip) await keep(heard.clip); else toast(t((e as Error).message === "mic" ? "noMic" : "tryAgain"));
    } finally { set("idle"); setPartial(""); }
  }
  // Hold to talk. A quick tap also works: it keeps listening until the next tap.
  const up = () => { if (ph.current !== "on" || sticky) return; if (Date.now() - downAt.current < 350) setSticky(true); else void finish(); };
  const down = () => { if (sticky) void finish(); else start(); };
  const micBtn = (<button type="button" aria-label={t("hold")} data-on={phase === "on"} disabled={phase === "busy"} className={`mic nosel grid touch-none place-items-center rounded-full border-4 border-white text-ink-deep disabled:opacity-70 ${wide ? "size-24" : "size-28"}`}
    onPointerDown={(e) => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); down(); }} onPointerUp={up} onPointerCancel={up} onContextMenu={(e) => e.preventDefault()}
    onKeyDown={(e) => { if ((e.key === " " || e.key === "Enter") && !e.repeat) { e.preventDefault(); if (ph.current === "on") void finish(); else { start(); setSticky(true); } } }}><MicIcon size={wide ? 44 : 52} strokeWidth={2.4} /></button>);
  const says = partial || (phase === "busy" ? t("working") : sticky ? t("tapToStop") : t("listening"));
  if (wide) return (
    <div className="mt-auto flex flex-col items-center gap-3 rounded-2xl bg-ink-deep p-4 text-center text-white">
      {micBtn}<p role={phase !== "idle" ? "status" : undefined} className="mt-1 min-h-12 leading-snug font-bold">{phase !== "idle" ? says : t("holdWide")}</p>
      <div className="grid w-full grid-cols-2 gap-2">{([[LayoutGrid, "tapEntry", () => open({ k: "tap", kind: "sale" })], [Camera, "photo", () => open({ k: "snap" })]] as const).map(([I, k, go]) => <button key={k} type="button" onClick={go} className="flex min-h-16 flex-col items-center justify-center rounded-xl bg-ink text-base font-bold"><I />{t(k)}</button>)}</div>
    </div>
  );
  const side = "flex w-20 flex-col items-center gap-1 rounded-xl py-2 text-base font-bold text-ink active:bg-desk";
  return (
    <div className="relative border-t-2 border-rule bg-white px-3 pt-2 pb-3">
      {phase !== "idle" && <div role="status" className="absolute inset-x-3 bottom-full mb-3 rounded-2xl bg-ink-deep p-4 text-center text-xl font-bold text-white">{says}</div>}
      <div className="flex items-end justify-between">
        <button type="button" className={side} onClick={() => open({ k: "tap", kind: "sale" })}><LayoutGrid size={30} />{t("tapEntry")}</button>
        <div className="-mt-12 flex flex-col items-center">
          {micBtn}
          <span className="mt-3 text-lg font-bold">{t("hold")}</span>
        </div>
        <button type="button" className={side} onClick={() => open({ k: "snap" })}><Camera size={30} />{t("photo")}</button>
      </div>
    </div>
  );
}

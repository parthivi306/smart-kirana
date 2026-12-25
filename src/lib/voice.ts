"use client";
import type { Extraction, Lang } from "./types";

/* eslint-disable @typescript-eslint/no-explicit-any */
export const MAX_MS = 28_000; // the speech service rejects clips over 30 s
export const PAUSE_MS = 2_500; // after a click: this much silence means he has finished
export const SILENT_MS = 8_000; // after a click: nothing was said at all
/** Which message to show when listening failed. */
export const voiceError = (e: unknown) => ({ mic: "noMic", network: "voiceNet" } as const)[(e as Error).message as "mic" | "network"] ?? "tryAgain";
export interface Heard { text?: string; clip?: Blob }
export interface Session { stop(): Promise<Heard>; cancel(): void }
export type Status = { claude: boolean; sarvam: boolean; locked: boolean; accounts?: boolean } | null;
/** Only needed when the server has ACCESS_CODE set. */
export const codeHeader = (): Record<string, string> => { const c = localStorage.getItem("accessCode"); return c ? { "x-access-code": c } : {}; };

export const hasWebSpeech = () => typeof window !== "undefined" && !!((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition);

/** Records a clip. Used with Sarvam, and always when there is no network. */
export async function recordClip(): Promise<Session> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { noiseSuppression: true, echoCancellation: true, autoGainControl: true } });
  const type = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"].find((m) => MediaRecorder.isTypeSupported(m));
  const rec = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const ended = new Promise<Blob>((res) => (rec.onstop = () => { stream.getTracks().forEach((t) => t.stop()); res(new Blob(chunks, { type: rec.mimeType })); }));
  rec.start();
  const stop = () => { if (rec.state !== "inactive") rec.stop(); return ended; };
  return { stop: async () => ({ clip: await stop() }), cancel: () => void stop() };
}

/** Joins the pieces the browser gives. Android repeats the whole sentence so far in every piece, so there a longer piece replaces the shorter one. */
export function joinHeard(parts: string[], android: boolean): string {
  const out: string[] = [];
  for (const p of parts.map((x) => x.replace(/\s+/g, " ").trim()).filter(Boolean)) {
    if (android && out.length && p.toLowerCase().startsWith(out[out.length - 1].toLowerCase())) out[out.length - 1] = p; else out.push(p);
  }
  return out.join(" ");
}

interface Live { onPartial?: (s: string) => void; onReady?: () => void; /** The service stopped for good: blocked mic, or no network. */ onFail?: () => void }
/** Browser speech service. Needs network, and cannot read saved clips. */
export async function webSpeech(lang: Lang, on: Live): Promise<Session> {
  const R = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
  const android = /Android/i.test(navigator.userAgent);
  let r: any, before = "", now = "", err = "", done = false, stopping = false, quick = 0, began = 0, finish: () => void = () => {};
  const ended = new Promise<void>((res) => (finish = res));
  const all = () => `${before} ${now}`.trim();
  const over = () => { done = true; finish(); };
  const listen = () => {
    r = new R(); began = Date.now();
    r.lang = lang === "hi" ? "hi-IN" : "en-IN"; r.interimResults = true; r.continuous = true;
    r.onaudiostart = () => on.onReady?.();
    r.onresult = (e: any) => { const s = joinHeard(Array.from(e.results as ArrayLike<any>).map((x) => x[0].transcript), android); if (s !== now) { now = s; on.onPartial?.(all()); } };
    r.onerror = (e: any) => { if (e.error !== "no-speech" && e.error !== "aborted") err = e.error; };
    // The browser stops by itself after a pause. Unless he asked to stop, keep the words and listen again.
    r.onend = () => {
      before = all(); now = "";
      if (stopping) return over();
      quick = Date.now() - began < 400 ? quick + 1 : 0;
      if (!err && quick < 3) { try { return listen(); } catch { err = "restart"; } }
      over(); on.onFail?.();
    };
    r.start();
  };
  listen();
  return {
    stop: async () => {
      if (!done) await new Promise((x) => setTimeout(x, 300)); // people let go while saying the last word
      stopping = true;
      if (!done) { try { r.stop(); } catch { /* already stopped */ } }
      await Promise.race([ended, new Promise((x) => setTimeout(x, 2500))]);
      const text = all();
      if (!text && ["not-allowed", "service-not-allowed", "audio-capture"].includes(err)) throw new Error("mic");
      if (!text && err) throw new Error("network");
      return { text };
    },
    cancel: () => { stopping = true; r.abort(); },
  };
}

export async function transcribe(clip: Blob): Promise<string> {
  const f = new FormData(); f.set("file", clip);
  const r = await fetch("/api/transcribe", { method: "POST", headers: codeHeader(), body: f });
  if (!r.ok) throw new Error("speech");
  return (await r.json()).text;
}
export async function parse(text: string): Promise<{ result: Extraction; reader: "claude" | "basic" }> {
  const r = await fetch("/api/parse", { method: "POST", headers: { "content-type": "application/json", ...codeHeader() }, body: JSON.stringify({ text }) });
  if (!r.ok) throw new Error("parse");
  return r.json();
}

export function speak(text: string, lang: Lang) {
  if (typeof speechSynthesis === "undefined") return;
  speechSynthesis.cancel();
  // "₹200" is read badly by many voices
  const u = new SpeechSynthesisUtterance(text.replace(/-?₹([\d,.]*\d)/g, (m, n) => `${m[0] === "-" ? "minus " : ""}${n.replace(/,/g, "")} ${lang === "hi" ? "रुपये" : "rupees"}`));
  u.lang = lang === "hi" ? "hi-IN" : "en-IN"; u.rate = 0.95;
  const v = speechSynthesis.getVoices().find((x) => x.lang.replace("_", "-") === u.lang);
  if (v) u.voice = v;
  speechSynthesis.speak(u);
}

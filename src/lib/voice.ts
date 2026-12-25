"use client";
import type { Extraction, Lang } from "./types";

/* eslint-disable @typescript-eslint/no-explicit-any */
export const MAX_MS = 28_000; // the speech service rejects clips over 30 s
export interface Heard { text?: string; clip?: Blob }
export interface Session { stop(): Promise<Heard>; cancel(): void }
export type Status = { claude: boolean; sarvam: boolean; locked: boolean } | null;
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

/** Browser speech service. Needs network, and cannot read saved clips. */
export async function webSpeech(lang: Lang, onPartial: (s: string) => void): Promise<Session> {
  const R = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
  const r = new R();
  r.lang = lang === "hi" ? "hi-IN" : "en-IN"; r.interimResults = true; r.continuous = true;
  let text = "", err = "", over = false, finish: () => void = () => {};
  const ended = new Promise<void>((res) => (finish = res));
  r.onresult = (e: any) => { text = Array.from(e.results as ArrayLike<any>).map((x) => x[0].transcript).join(" ").replace(/\s+/g, " ").trim(); onPartial(text); };
  r.onerror = (e: any) => { err = e.error; };
  r.onend = () => { over = true; finish(); };
  r.start();
  return {
    stop: async () => {
      if (!over) r.stop();
      await Promise.race([ended, new Promise((x) => setTimeout(x, 2500))]);
      if (!text && (err === "not-allowed" || err === "service-not-allowed")) throw new Error("mic");
      if (!text && err === "network") throw new Error("network");
      return { text };
    },
    cancel: () => r.abort(),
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

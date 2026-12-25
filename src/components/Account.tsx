"use client";
import { useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { CloudUpload, KeyRound, LogIn, LogOut, Mic as MicIcon, Smartphone, Trash2, UserPlus } from "lucide-react";
import { db, patchSettings } from "@/lib/db";
import { backupName, download } from "@/lib/files";
import { makeBackup } from "@/lib/ledger";
import { seedDemo } from "@/lib/seed";
import { attach, detach, forgetShop, hasOwnData, pending, remoteRev, syncNow, type ShopInfo } from "@/lib/sync";
import { useApp, type Key } from "./ctx";
import { Btn, Card, Chip, NumPad, Sheet, useSay } from "./ui";

type Mode = "signup" | "signin" | "reset";
type Answer = { ok: true; shop: ShopInfo; recovery?: string } | { ok: false; error: string };
async function api(action: string, data: object): Promise<Answer> {
  try {
    const r = await fetch("/api/auth", { method: "POST", headers: { "content-type": "application/json", "x-sk": "1" }, body: JSON.stringify({ action, data }) });
    return (await r.json()) as Answer;
  } catch { return { ok: false, error: "net" }; }
}
const KNOWN = ["phone", "pin", "easyPin", "shop", "recovery", "upi", "taken", "wrong", "locked", "signedOut", "off", "net"];
const errorKey = (e: string) => (KNOWN.includes(e) ? `e_${e}` : "tryAgain") as Key;

/** Sign up, sign in or reset the PIN: mobile number and PIN on the number pad, shop name by voice. */
export function Account({ start }: { start?: Mode }) {
  const { t, settings, close, toast, ask, status } = useApp();
  const [mode, setMode] = useState<Mode>(start ?? "signup"), [shop, setShop] = useState(""), [phone, setPhone] = useState(settings.account?.phone ?? ""), [pin, setPin] = useState(""), [again, setAgain] = useState(""), [code, setCode] = useState("");
  const [pad, setPad] = useState<"phone" | "pin" | "again" | "code" | null>(null), [error, setError] = useState<Key | null>(null), [busy, setBusy] = useState(false), [sample, setSample] = useState(false), [recovery, setRecovery] = useState("");
  const [ownShop] = useState(!settings.demo && settings.onboarded), say = useSay(setShop);
  const go = (m: Mode) => { setMode(m); setError(null); setPin(""); setAgain(""); };
  const finish = () => { close(); toast(t("signedIn")); };

  async function connect(s: ShopInfo) {
    const same = settings.account?.shopId === s.id;
    if (!same && (await hasOwnData(s.id))) {
      // An account with nothing in it yet can simply take what is on the phone.
      if (!settings.account && (await remoteRev()) === 0) { await attach(s, "keep"); return finish(); }
      return ask(t("replaceAsk"), () => void makeBackup().then((b) => download(b, backupName())).then(() => attach(s, "replace")).then(finish));
    }
    await attach(s, same ? "keep" : "replace"); finish();
  }
  async function submit() {
    if (busy) return;
    if (mode === "signup" && !shop.trim()) return setError("e_shop");
    if (phone.length !== 10) return setError("e_phone");
    if (mode === "reset" && code.length !== 10) return setError("e_recovery");
    if (pin.length !== 6) return setError("e_pin");
    if (mode !== "signin" && pin !== again) return setError("pinNoMatch");
    if (!navigator.onLine) return setError("e_net");
    setBusy(true); setError(null);
    try {
      const r = await api(mode, mode === "signup" ? { shop, phone, pin } : mode === "signin" ? { phone, pin } : { phone, pin, recovery: code });
      if (!r.ok) return setError(errorKey(r.error));
      if (mode !== "signup") return await connect(r.shop);
      if (!ownShop && sample && !(await db.skus.count())) await seedDemo();
      setRecovery(r.recovery!);
      await attach(r.shop, ownShop || sample ? "keep" : "replace");
    } catch (e) { console.error(e); setError("tryAgain"); } finally { setBusy(false); }
  }

  if (recovery) return (
    <Sheet title={t("recoveryCode")} footer={<Btn tone="got" className="w-full min-h-16 text-xl" onClick={finish}>{t("wroteDown")}</Btn>}>
      <p className="num rounded-3xl bg-white py-8 text-center text-4xl font-bold tracking-widest text-ink">{recovery.slice(0, 5)} {recovery.slice(5)}</p>
      <p className="mt-4 text-xl font-bold">{t("recoveryNote")}</p>
    </Sheet>
  );
  const field = (label: string, value: string, key: "phone" | "pin" | "again" | "code", secret?: boolean) => (
    <button type="button" onClick={() => setPad(key)} className="soft flex min-h-16 w-full items-center justify-between gap-3 rounded-2xl bg-white px-4 text-left">
      <span className="font-bold text-soft">{label}</span><span className="num text-2xl font-bold">{value ? (secret ? "•".repeat(value.length) : value) : "—"}</span>
    </button>
  );
  const values = { phone, pin, again, code }, setters = { phone: setPhone, pin: setPin, again: setAgain, code: setCode };
  return (
    <Sheet title={t(mode === "signup" ? "signUp" : mode === "signin" ? "signIn" : "forgotPin")} footer={<div>
      {error && <p role="alert" className="mb-2 text-center font-bold text-due">{t(error)}</p>}
      <Btn tone="ink" className="w-full min-h-16 text-xl" disabled={busy || status?.accounts === false} icon={mode === "signup" ? <UserPlus /> : <LogIn />} onClick={() => void submit()}>{busy ? t("working") : t(mode === "signup" ? "createAccount" : mode === "signin" ? "signIn" : "setNewPin")}</Btn>
    </div>}>
      <div className="space-y-3">
        {status?.accounts === false && <p className="rounded-2xl bg-gold p-3 font-bold text-ink-deep">{t("e_off")}</p>}
        {mode === "signup" && <div className="soft flex items-center gap-2 rounded-2xl bg-white p-2">
          <button type="button" onClick={say.toggle} aria-label={t("sayName")} className={`grid size-14 shrink-0 place-items-center rounded-xl ${say.on ? "bg-due text-white" : "bg-gold text-ink-deep"}`}><MicIcon /></button>
          <input value={shop} onChange={(e) => setShop(e.target.value)} maxLength={60} aria-label={t("shopName")} placeholder={say.on ? t("listening") : t("shopName")} className="min-h-14 min-w-0 flex-1 rounded-xl px-2 text-xl font-bold placeholder:text-soft" />
        </div>}
        {field(t("mobile"), phone, "phone")}
        {mode === "reset" && field(t("recoveryCode"), code, "code")}
        {field(t(mode === "reset" ? "newPinSix" : "pinSix"), pin, "pin", true)}
        {mode !== "signin" && field(t("pinAgain"), again, "again", true)}
        {mode === "signup" && (ownShop ? <p className="rounded-2xl bg-got-bg p-3 font-bold text-got">{t("willUpload")}</p> : <div><p className="mb-2 font-bold">{t("startWith")}</p><div className="flex flex-wrap gap-2"><Chip on={!sample} onClick={() => setSample(false)}>{t("startBlank")}</Chip><Chip on={sample} onClick={() => setSample(true)}>{t("startSample")}</Chip></div></div>)}
        <div className="flex flex-wrap justify-between gap-2 pt-1">
          <button type="button" className="min-h-14 font-bold text-ink underline underline-offset-4" onClick={() => go(mode === "signup" ? "signin" : "signup")}>{t(mode === "signup" ? "haveAccount" : "noAccount")}</button>
          {mode === "signin" && <button type="button" className="min-h-14 font-bold text-ink underline underline-offset-4" onClick={() => go("reset")}>{t("forgotPin")}</button>}
        </div>
        <p className="text-base text-soft">{t("accountPrivacy")}</p>
      </div>
      {pad && <NumPad key={pad} title={t(pad === "phone" ? "mobile" : pad === "code" ? "recoveryCode" : pad === "again" ? "pinAgain" : "pinSix")} max={pad === "pin" || pad === "again" ? 6 : 10} secret={pad === "pin" || pad === "again"} digits start={pad === "phone" || pad === "code" ? values[pad] : ""} onClose={() => setPad(null)} onOk={(_, raw) => { setters[pad](raw); setError(null); setPad(null); }} />}
    </Sheet>
  );
}

/** In More: who is signed in, whether everything is saved online, sign out and delete. */
export function AccountCard() {
  const { t, lang, settings: s, open, ask, toast, online, close, status, books } = useApp(), [pinFor, setPinFor] = useState<"recovery" | "delete" | null>(null), [code, setCode] = useState("");
  const waiting = useLiveQuery(async () => (s.account ? (await pending()).length : 0), [s.account?.shopId, s.lastSync, books]) ?? 0;
  if (!s.account) return (
    <Card className="space-y-3"><h3 className="flex items-center gap-2 text-xl font-bold"><Smartphone />{t("account")}</h3><p>{t("guestNote")}</p>
      {status?.accounts === false ? <p className="font-bold text-soft">{t("e_off")}</p> : <div className="grid grid-cols-2 gap-2"><Btn tone="ink" icon={<UserPlus />} onClick={() => open({ k: "account", start: "signup" })}>{t("signUp")}</Btn><Btn icon={<LogIn />} onClick={() => open({ k: "account", start: "signin" })}>{t("signIn")}</Btn></div>}
    </Card>
  );
  async function signOut() {
    if (!online) return toast(t("e_net"));
    await syncNow();
    const left = (await pending()).length;
    ask(left ? t("signOutLost", { n: left }) : t("signOutAsk"), () => void api("signout", {}).then(async (r) => { if (!r.ok) return toast(t("e_net")); close(); await forgetShop(); }));
  }
  async function withPin(pin: string) {
    const why = pinFor; setPinFor(null);
    if (why === "delete") {
      const r = await api("delete", { pin });
      if (!r.ok) return toast(t(errorKey(r.error)));
      await detach(); return toast(t("accountDeleted"));
    }
    const r = await api("recovery", { pin });
    if (!r.ok) return toast(t(errorKey(r.error)));
    setCode((r as { recovery?: string }).recovery ?? "");
  }
  return (
    <Card className="space-y-3">
      <h3 className="flex items-center gap-2 text-xl font-bold"><CloudUpload />{t("account")}</h3>
      <p><b>{s.shopName}</b> · <span className="num">{s.account.phone}</span></p>
      {s.account.expired ? <Btn tone="due" className="w-full" onClick={() => open({ k: "account", start: "signin" })}>{t("signInAgain")}</Btn>
        : <><p className={waiting || s.syncError ? "font-bold text-due" : "font-bold text-got"}>{s.syncError ? t("syncProblem") : waiting ? t("notYetSaved", { n: waiting }) : s.lastSync ? t("savedOnline", { t: new Date(s.lastSync).toLocaleTimeString(lang === "hi" ? "hi-IN" : "en-IN", { hour: "numeric", minute: "2-digit" }) }) : t("working")}</p>
          <Btn className="w-full" icon={<CloudUpload />} disabled={!online} onClick={() => void syncNow().then((r) => toast(t(r === "ok" ? "done" : r === "offline" ? "e_net" : "syncProblem")))}>{t("saveNow")}</Btn></>}
      {code && <p className="rounded-xl bg-desk p-3 font-bold">{t("recoveryCode")}: <span className="num text-2xl">{code}</span></p>}
      <div className="grid grid-cols-2 gap-2"><Btn icon={<LogOut />} onClick={() => void signOut()}>{t("signOut")}</Btn><Btn icon={<KeyRound />} onClick={() => setPinFor("recovery")}>{t("newCode")}</Btn></div>
      <button type="button" onClick={() => ask(t("delAccountAsk"), () => setPinFor("delete"))} className="flex min-h-14 w-full items-center justify-center gap-2 font-bold text-due"><Trash2 size={20} />{t("delAccount")}</button>
      {pinFor && <NumPad title={t("pinSix")} max={6} secret onClose={() => setPinFor(null)} onOk={(_, raw) => void withPin(raw)} />}
    </Card>
  );
}
/** Keeps an account's UPI ID the same on every phone. */
export async function saveUpi(id: string, signedIn: boolean): Promise<Key | null> {
  if (signedIn) {
    const r = await api("upi", { upiId: id });
    if (!r.ok) return errorKey(r.error);
  }
  await patchSettings({ upiId: id });
  return null;
}

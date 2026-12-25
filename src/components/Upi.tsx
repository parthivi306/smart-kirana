"use client";
import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Check } from "lucide-react";
import { emptyDraft } from "@/lib/engine";
import { fmt } from "@/lib/money";
import { HANDLES, upiLink, validUpi } from "@/lib/upi";
import { saveUpi } from "./Account";
import { useApp } from "./ctx";
import { Btn, Chip, NumPad, Sheet } from "./ui";

/** A QR code any UPI app can scan. The first time, he gives his UPI ID. */
export function Upi({ amount, customerId }: { amount?: number; customerId?: string }) {
  const { t, settings: s, toast, open, owner } = useApp(), [edit, setEdit] = useState(false), [num, setNum] = useState(""), [typed, setTyped] = useState(""), [pad, setPad] = useState(false), [img, setImg] = useState("");
  const link = s.upiId ? upiLink(s.upiId, s.shopName ?? t("shop"), amount) : null;
  useEffect(() => { let on = true; if (link) void QRCode.toDataURL(link, { width: 640, margin: 2 }).then((x) => on && setImg(x)); return () => { on = false; }; }, [link]);
  async function save(id: string) {
    if (!validUpi(id)) return toast(t("e_upi"));
    const failed = await saveUpi(id, !!s.account);
    if (failed) return toast(t(failed));
    setEdit(false); setTyped(""); setNum("");
  }
  // A helper may show the owner's code, never set whose account the money goes to.
  if (!link && !owner) return <Sheet title={t("upiTitle")}><p className="rounded-2xl bg-gold p-3 text-xl font-bold text-ink-deep">{t("upiOwner")}</p></Sheet>;
  if (!link || edit) return (
    <Sheet title={t("myUpi")}>
      <div className="space-y-4">
        <p className="text-xl font-bold">{t("upiSetup")}</p>
        <button type="button" onClick={() => setPad(true)} className="soft flex min-h-16 w-full items-center justify-between rounded-2xl bg-white px-4"><span className="font-bold text-soft">{t("mobile")}</span><span className="num text-2xl font-bold">{num || "—"}</span></button>
        {num.length === 10 && <div><p className="mb-2 font-bold">{t("chooseBank")}</p><div className="flex flex-wrap gap-2">{HANDLES.map((h) => <Chip key={h} onClick={() => void save(`${num}@${h}`)}>@{h}</Chip>)}</div></div>}
        <form className="soft flex gap-2 rounded-2xl bg-white p-2" onSubmit={(e) => { e.preventDefault(); void save(typed.trim()); }}>
          <input value={typed} onChange={(e) => setTyped(e.target.value)} maxLength={80} inputMode="email" autoCapitalize="none" aria-label={t("myUpi")} placeholder={t("orTypeUpi")} className="min-h-14 min-w-0 flex-1 rounded-xl px-2 text-lg placeholder:text-soft" />
          <Btn type="submit" tone="ink" disabled={!typed.trim()}>{t("ok")}</Btn>
        </form>
      </div>
      {pad && <NumPad title={t("mobile")} max={10} digits onClose={() => setPad(false)} onOk={(_, raw) => { setNum(raw.length === 10 ? raw : ""); setPad(false); if (raw.length !== 10) toast(t("e_phone")); }} />}
    </Sheet>
  );
  return (
    <Sheet title={t("upiTitle")} footer={amount ? <Btn tone="got" className="w-full min-h-16 text-xl" icon={<Check />} onClick={() => open({ k: "confirm", draft: { ...emptyDraft(customerId ? "payment" : "sale", "tap"), customerId, total: amount, rest: "upi" } })}>{t("moneyCame")}</Btn> : undefined}>
      <div className="soft rounded-3xl bg-white p-4 text-center">
        <p className="font-bold text-soft">{t("scanPay")}</p>
        {amount ? <p className="num text-4xl font-bold text-ink">{fmt(amount)}</p> : null}
        {img && <img src={img} alt={t("upiTitle")} data-upi={link} className="mx-auto w-full max-w-72" />}
        <p className="num font-bold break-all">{s.upiId}</p>
        {owner && <button type="button" onClick={() => setEdit(true)} className="min-h-14 font-bold text-ink underline underline-offset-4">{t("change")}</button>}
      </div>
      <p className="mt-3 rounded-2xl bg-gold p-3 font-bold text-ink-deep">{t("checkUpi")}</p>
    </Sheet>
  );
}

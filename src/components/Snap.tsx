"use client";
import { useRef, useState } from "react";
import { BookOpen, Check, CircleAlert, Minus, Plus, ReceiptText, Store, X } from "lucide-react";
import { buildDraft, emptyDraft, evaluate, newId, remaining, stockOf } from "@/lib/engine";
import { approve } from "@/lib/ledger";
import { matchName } from "@/lib/match";
import { basis, fmt, fmtQty, rs, toBase } from "@/lib/money";
import { codeHeader } from "@/lib/voice";
import type { Draft, Extraction } from "@/lib/types";
import type { PhotoResult } from "@/server/schema";
import { useApp } from "./ctx";
import { Btn, Card, NumPad, Sheet, Tag } from "./ui";
import { CustomerTiles } from "./Pickers";

type Kind = "bill" | "shelf" | "khata";
async function shrink(file: File): Promise<string> {
  const img = await createImageBitmap(file), k = Math.min(1, 1800 / Math.max(img.width, img.height));
  const c = document.createElement("canvas"); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.85).split(",")[1];
}
const pageDate = (d: string | null) => { const m = d?.match(/^(\d{4})-(\d\d)-(\d\d)$/); const x = m ? new Date(+m[1], +m[2] - 1, +m[3], 12).getTime() : NaN; return x > 0 && x <= Date.now() ? x : Date.now(); };
const blank: Extraction = { intent: "stock", customer: null, items: [], total: null, cash: null, upi: null, udhaar: null, rest: null, lossReason: null, expense: null, question: null };

export function Snap() {
  const { t, books, open, online, toast, status } = useApp();
  const [kind, setKind] = useState<Kind>("bill"), [busy, setBusy] = useState(false), [res, setRes] = useState<{ r: PhotoResult; sample: boolean; kind: Kind } | null>(null), input = useRef<HTMLInputElement>(null);
  async function read(k: Kind, file?: File) {
    setBusy(true);
    try {
      const r = await fetch("/api/snap", { method: "POST", headers: { "content-type": "application/json", ...codeHeader() }, body: JSON.stringify({ kind: k, image: file ? await shrink(file) : undefined }) });
      if (!r.ok) throw new Error("photo");
      const { result, sample } = (await r.json()) as { result: PhotoResult; sample: boolean };
      if (!result.rows.length) throw new Error("empty");
      if (k === "bill") {
        const d = buildDraft({ ...blank, items: result.rows.map((x) => ({ name: x.name, qty: x.qty, unit: x.unit, amount: x.amount })) }, "", books, "photo", pageDate(result.date))!;
        d.lines = d.lines.map((l, i) => ({ ...l, unsure: result.rows[i].unsure, expiry: /^\d{4}-\d\d-\d\d$/.test(result.rows[i].expiry ?? "") ? result.rows[i].expiry : null }));
        open({ k: "confirm", draft: d, sample });
      } else setRes({ r: result, sample, kind: k });
    } catch (e) { console.error(e); toast(t("photoFail")); } finally { setBusy(false); }
  }
  if (res?.kind === "khata") return <KhataRows r={res.r} sample={res.sample} />;
  if (res?.kind === "shelf") return <ShelfRows r={res.r} sample={res.sample} />;
  const opts = [["bill", ReceiptText, "snapBill", "snapBillD"], ["khata", BookOpen, "snapKhata", "snapKhataD"], ["shelf", Store, "snapShelf", "snapShelfD"]] as const;
  return (
    <Sheet title={t("snapWhat")}>
      {busy ? <p role="status" className="grid min-h-60 place-items-center text-2xl font-bold">{t("readingPhoto")}</p> : <div className="space-y-3">
        {!online && <p className="rounded-xl bg-ink-deep p-3 font-bold text-white">{t("offline")}</p>}
        {status && !status.claude && <p className="rounded-xl bg-gold p-3 font-bold text-ink-deep">{t("sampleNote")}</p>}
        {opts.map(([k, I, a, b]) => <Card key={k}><button type="button" disabled={!online} onClick={() => { if (!status?.claude) return void read(k); setKind(k); input.current!.click(); }} className="flex min-h-20 w-full items-center gap-4 text-left disabled:opacity-50"><I size={44} className="shrink-0 text-ink" /><span><b className="block text-xl">{t(a)} {status && !status.claude && <Tag>{t("trySample")}</Tag>}</b><span className="text-soft">{t(b)}</span></span></button></Card>)}
        <input ref={input} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void read(kind, f); }} />
      </div>}
    </Sheet>
  );
}

/** Old notebook page: each row becomes one udhaar entry. Stock is not touched, those goods left long ago. */
function KhataRows({ r, sample }: { r: PhotoResult; sample: boolean }) {
  const { t, books, close, toast, actor, cust } = useApp();
  const [rows, setRows] = useState(() => r.rows.map((x) => {
    const ids = x.customer ? matchName(x.customer, books.customers, (c) => [c.name, ...c.aliases]) : [];
    const d: Draft = { ...emptyDraft("sale", "photo", pageDate(r.date)), total: x.amount === null ? null : rs(x.amount), rest: "udhaar", heard: [x.name, x.qty, x.unit].filter(Boolean).join(" "), customerId: ids.length === 1 ? ids[0] : undefined, customerName: x.customer ?? undefined, customerCandidates: ids };
    return { d, unsure: x.unsure };
  }));
  const [amt, setAmt] = useState<string | null>(null), [who, setWho] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const upd = (id: string, p: Partial<Draft>) => setRows((o) => o.map((x) => (x.d.id === id ? { d: { ...x.d, ...p }, unsure: false } : x)));
  const left = rows.filter((x) => x.unsure || !evaluate(x.d, books).ok).length;
  async function all() { setBusy(true); try { for (const x of rows) await approve(x.d, actor); close(); toast(t("saved")); } catch (e) { console.error(e); toast(t("tryAgain")); setBusy(false); } }
  const cur = rows.find((x) => x.d.id === who)?.d;
  return (
    <Sheet title={t("snapKhata")} footer={<Btn tone="got" className="w-full min-h-16 text-xl" icon={<Check />} disabled={busy || left > 0 || !rows.length} onClick={() => void all()}>{left ? t("rowsLeft", { n: left }) : t("approveAll", { n: rows.length })}</Btn>}>
      {sample && <p className="mb-3 rounded-xl bg-gold p-3 font-bold text-ink-deep">{t("sampleNote")}</p>}
      <div className="ledger rounded-2xl pr-2">{rows.map(({ d, unsure }) => {
        const c = books.customers.find((x) => x.id === d.customerId);
        return <div key={d.id} className={`ledger-row py-2 ${unsure ? "bg-gold/20" : ""}`}><div className="flex items-center gap-2"><button type="button" onClick={() => setWho(d.id)} className="min-h-14 flex-1 text-left"><b className="text-xl">{c ? cust(c) : d.customerName ?? t("who")}</b>{!c && <> <Tag>{t("addCustomer")}</Tag></>}<span className="block text-base text-soft">{d.heard}</span></button><button type="button" onClick={() => setAmt(d.id)} className="num min-h-14 px-2 text-xl font-bold text-due underline decoration-dotted underline-offset-4">{d.total === null ? "₹?" : fmt(d.total)}</button><button type="button" aria-label={t("remove")} onClick={() => setRows((o) => o.filter((x) => x.d.id !== d.id))} className="grid size-12 place-items-center text-soft"><X /></button></div>{unsure && <button type="button" onClick={() => upd(d.id, {})} className="flex min-h-12 items-center gap-2 font-bold"><CircleAlert size={18} />{t("unsure")} · <u>{t("right")}</u></button>}</div>;
      })}</div>
      {amt && <NumPad title={`₹ ${t("udhaar")}`} onClose={() => setAmt(null)} onOk={(n) => { upd(amt, { total: Math.round(n * 100) }); setAmt(null); }} />}
      {cur && <><Sheet nested title={t("who")} onClose={() => setWho(null)}><CustomerTiles ids={cur.customerCandidates} spoken={cur.customerName} onPick={(id) => { upd(cur.id, { customerId: id }); setWho(null); }} onNew={(name) => { upd(cur.id, { customerId: undefined, customerName: name, customerCandidates: [] }); setWho(null); }} /></Sheet></>}
    </Sheet>
  );
}

/** Stock check: the count is an estimate, he corrects it, and only then is a difference written as missing. */
function ShelfRows({ r, sample }: { r: PhotoResult; sample: boolean }) {
  const { t, lang, books, sku, open, today } = useApp();
  const [rows, setRows] = useState(() => { const left = remaining(books.batches, books.txns); return r.rows.flatMap((x) => { const ids = matchName(x.name, books.skus, (s) => [s.hi, s.en, ...s.aliases]); const s = ids.length === 1 ? books.skus.find((y) => y.id === ids[0])! : null; return s ? [{ s, seen: (x.qty === null ? null : toBase(x.qty, x.unit, s.unit)) ?? 0, book: stockOf(s.id, books.batches, left, today).good, unsure: x.unsure }] : []; }); });
  // Anything we could not tie to one item is listed, not dropped quietly.
  const skipped = r.rows.filter((x) => matchName(x.name, books.skus, (s) => [s.hi, s.en, ...s.aliases]).length !== 1).map((x) => x.name);
  const less = rows.filter((x) => x.seen < x.book);
  const draft = (): Draft => ({ ...emptyDraft("loss", "photo"), reason: "missing", lines: less.map((x) => ({ key: newId(), spoken: "", candidates: [], skuId: x.s.id, qty: x.book - x.seen, amount: null })) });
  const step = (i: number, n: number) => setRows((o) => o.map((x, j) => (j === i ? { ...x, unsure: false, seen: Math.max(0, x.seen + n * (x.s.unit === "pc" ? 1 : basis(x.s.unit) / 2)) } : x)));
  return (
    <Sheet title={t("snapShelf")} footer={less.length ? <Btn tone="due" className="w-full min-h-16" onClick={() => open({ k: "confirm", draft: draft(), sample })}>{t("markMissing")} ({less.length})</Btn> : <p className="py-3 text-center text-xl font-bold text-got">{rows.length ? t("allMatch") : t("photoFail")}</p>}>
      {sample && <p className="mb-3 rounded-xl bg-gold p-3 font-bold text-ink-deep">{t("sampleNote")}</p>}
      <p className="mb-3 font-bold">{t("estimate")}</p>
      {skipped.length > 0 && <p className="mb-3 rounded-xl bg-due-bg p-3 font-bold text-due">{t("notMatched", { list: skipped.join(", ") })}</p>}
      <div className="space-y-2">{rows.map((x, i) => <Card key={x.s.id} className={x.unsure ? "border-2 border-gold" : ""}><div className="flex items-center gap-2"><div className="flex-1"><b className="block leading-tight">{sku(x.s)}</b><span className="text-soft">{t("inBook", { q: fmtQty(x.book, x.s.unit, lang) })}</span>{x.seen !== x.book && <span className="block"><Tag tone={x.seen < x.book ? "due" : "ink"}>{x.seen < x.book ? `${t("r_missing")} ${fmtQty(x.book - x.seen, x.s.unit, lang)}` : t("extraSeen")}</Tag></span>}</div><button type="button" aria-label="−" onClick={() => step(i, -1)} className="grid size-14 place-items-center rounded-xl bg-desk"><Minus /></button><b className="num min-w-10 text-center text-2xl">{x.s.unit === "pc" ? x.seen : fmtQty(x.seen, x.s.unit, lang)}</b><button type="button" aria-label="+" onClick={() => step(i, 1)} className="grid size-14 place-items-center rounded-xl bg-desk"><Plus /></button></div>{x.unsure && <p className="mt-1 flex items-center gap-1 font-bold"><CircleAlert size={18} />{t("unsure")}</p>}</Card>)}</div>
    </Sheet>
  );
}

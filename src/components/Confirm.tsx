"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Banknote, Check, CircleAlert, NotebookPen, Plus, Smartphone, Trash2, X } from "lucide-react";
import { evaluate, needsExpiry, newId, withPayment, type Problem } from "@/lib/engine";
import { approve } from "@/lib/ledger";
import { db } from "@/lib/db";
import { fmt, fmtQty, basis } from "@/lib/money";
import type { Draft, DraftLine, LossReason, PayMode } from "@/lib/types";
import { matchName } from "@/lib/match";
import { useApp, type Key } from "./ctx";
import { Btn, Chip, NumPad, SayName, Sheet, Tag } from "./ui";
import { CustomerTiles, ExpiryChips, perUnit, qtyUnits, SkuTiles } from "./Pickers";

const HEAD: Record<Draft["kind"], Key> = { sale: "sale", stock: "stockIn", payment: "payment", loss: "stockLoss", badDebt: "badDebt", expense: "expense", supplierPay: "supplierPay" };
export const PAY_ICON = { cash: Banknote, upi: Smartphone, udhaar: NotebookPen };
type Edit = { f: "qty" | "amount" | "cost" | "price"; line: string } | { f: "total" | PayMode } | null;
type Pick = { p: "sku"; line: string | null } | { p: "customer" } | { p: "supplier" } | null;

export function Confirm({ draft, clipId, sample }: { draft: Draft; clipId?: string; sample?: boolean }) {
  const { t, lang, books, dists, close, toast, say, actor, sku, cust } = useApp();
  const [d, setD] = useState(draft), [edit, setEdit] = useState<Edit>(null), [pick, setPick] = useState<Pick>(null), [busy, setBusy] = useState(false), [split, setSplit] = useState(false);
  const ev = useMemo(() => evaluate(d, books), [d, books]);
  const customer = books.customers.find((c) => c.id === d.customerId), who = customer ? cust(customer) : d.customerName;
  const supplier = dists.find((x) => x.id === d.supplierId), out = d.kind === "expense" || d.kind === "supplierPay";
  const due = d.kind === "sale" ? ev.pay.udhaar > 0 : out || d.kind === "loss" || d.kind === "badDebt";
  const setLine = (key: string, p: Partial<DraftLine>) => setD((o) => ({ ...o, lines: o.lines.map((l) => (l.key === key ? { ...l, unsure: false, ...p } : l)) }));
  const lname = (l: DraftLine) => { const s = books.skus.find((x) => x.id === l.skuId); return s ? sku(s) : l.spoken; };

  // Reads the entry aloud once. Never the customer's old balance: other people are listening.
  const spoken = useRef(false);
  useEffect(() => {
    if (spoken.current) return; spoken.current = true;
    if (d.source === "tap") return;
    const parts = ev.lines.map((l, i) => `${lname(d.lines[i])}${l.qty ? " " + fmtQty(l.qty, l.unit, lang) : ""}`);
    say([who, t(HEAD[d.kind]), ...parts, ev.total ? fmt(ev.total) : "", d.kind === "sale" && ev.pay.udhaar ? `${t("udhaar")} ${fmt(ev.pay.udhaar)}` : ""].filter(Boolean).join(", "));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function save(x: Draft) {
    if (busy) return; setBusy(true);
    try {
      const txn = await approve(x, actor);
      if (clipId) await db.clips.delete(clipId);
      navigator.vibrate?.(40); close(); toast(t("saved"), txn.id);
    } catch (e) { console.error(e); toast(t("tryAgain")); setBusy(false); }
  }
  const only = (...p: Problem[]) => ev.problems.length > 0 && ev.problems.every((q) => p.includes(q));
  const pay = (m: PayMode) => {
    const x = withPayment(d, m), e = evaluate(x, books);
    setD(x);
    if (e.ok) void save(x); else if (e.problems.includes("customer")) setPick({ p: "customer" });
  };
  const splitTo = (mode: PayMode) => setD((o) => ({ ...o, [mode]: null, rest: mode }));
  // The button always answers. If something is missing it says what, and goes there.
  const missing = [...new Set(ev.problems)].map((p) => t(`n_${p}` as Key));
  const body = useRef<HTMLDivElement>(null);
  const tryNow = () => { if (ev.ok) return void save(d); navigator.vibrate?.([30, 40, 30]); toast(`${t("need")}: ${missing.join(", ")}`); body.current?.querySelector("[data-need]")?.scrollIntoView({ block: "center", behavior: "smooth" }); if (only("customer")) setPick({ p: "customer" }); else if (only("supplier")) setPick({ p: "supplier" }); else if (only("amount")) setEdit({ f: "total" }); };
  const askPay = ev.problems.includes("pay");
  const lineOf = (key: string) => ev.lines.find((l) => l.key === key)!;

  const footer = askPay && only("pay") ? (
    <div>
      <p className="mb-2 text-center font-bold">{t(out ? "paidBy" : "payHow")}</p>
      <div className="grid grid-cols-3 gap-2">
        {(d.kind !== "sale" ? (["cash", "upi"] as const) : (["cash", "upi", "udhaar"] as const)).map((m) => { const I = PAY_ICON[m]; return <Btn key={m} tone={m === "udhaar" ? "due" : "got"} disabled={busy} className="flex-col min-h-18" icon={<I />} onClick={() => pay(m)}>{t(m)}</Btn>; })}
      </div>
      <button type="button" className="mt-2 min-h-12 w-full font-bold text-soft" onClick={close}>{t("wrong")}</button>
    </div>
  ) : (
    <div>{missing.length > 0 && <p className="mb-2 flex items-center justify-center gap-2 text-center font-bold text-due"><CircleAlert size={20} className="shrink-0" /><span>{t("need")}: {missing.join(", ")}</span></p>}
    <div className="flex gap-2">
      <Btn className="flex-1 min-h-16" icon={<X />} onClick={() => { close(); toast(t("discard")); }}>{t("wrong")}</Btn>
      <Btn className={`flex-[2] min-h-16 text-xl ${ev.ok ? "" : "opacity-60"}`} tone="got" icon={<Check />} disabled={busy} onClick={tryNow}>{t("right")}</Btn>
    </div></div>
  );

  return (
    <Sheet title={t(HEAD[d.kind])} footer={footer}>
      <div ref={body}>
      {sample && <p className="mb-3 rounded-xl bg-gold p-3 font-bold text-ink-deep">{t("sampleNote")}</p>}
      {d.heard && <p className="mb-3 px-1 text-lg text-soft">{t("heard")}: <q className="font-semibold text-text">{d.heard}</q></p>}
      <div className="ledger overflow-hidden rounded-2xl pr-3">
        {(d.kind === "payment" || d.kind === "badDebt" || due || who) && d.kind !== "loss" && !out && (
          <button data-need={ev.problems.includes("customer") ? "" : undefined} type="button" onClick={() => setPick({ p: "customer" })} className="ledger-row flex min-h-14 w-full items-center justify-between py-2 text-left">
            <span className={`text-2xl font-bold ${who ? "" : "text-due"}`}>{who ?? t("who")}</span>
            {!customer && who && <Tag>{d.customerCandidates?.length ? t("whichItem") : t("newCustomer", { name: "" }).replace(/[:\s]+$/, "")}</Tag>}
          </button>
        )}
        {d.kind === "sale" && !due && !who && <button type="button" onClick={() => setPick({ p: "customer" })} className="ledger-row flex min-h-14 w-full items-center gap-2 text-left font-bold text-soft"><Plus />{t("addName")}</button>}
        {d.kind === "sale" && !due && who && <button type="button" onClick={() => setD({ ...d, customerId: undefined, customerName: undefined, customerCandidates: [] })} className="ledger-row flex min-h-14 w-full items-center gap-2 text-left text-soft"><X size={20} />{t("removeName")}</button>}
        {out && <p className="ledger-row flex min-h-14 items-center text-2xl font-bold">{d.kind === "expense" ? (d.expense ? t(`x_${d.expense}`) : t("expense")) : supplier?.name.replace("Demo: ", "") ?? t("whichSupplier")}</p>}
        {d.lines.map((l) => {
          const e = lineOf(l.key), stock = d.kind === "stock";
          return (
            <div key={l.key} data-need={e.problem ? "" : undefined} className={`ledger-row py-2 ${l.unsure ? "bg-gold/20" : ""}`}>
              <div className="flex items-center gap-1">
                <button type="button" onClick={() => setPick({ p: "sku", line: l.key })} className="min-h-12 flex-1 text-left text-lg font-bold leading-tight">{lname(l)}</button>
                <button type="button" onClick={() => setEdit({ f: "qty", line: l.key })} className={`num min-h-12 rounded-lg px-2 font-bold underline decoration-dotted underline-offset-4 ${e.problem === "qty" ? "bg-due-bg text-due" : ""}`}>{e.qty ? fmtQty(e.qty, e.unit, lang) : t("howMuch")}</button>
                {!stock && d.kind !== "loss" && <button type="button" onClick={() => setEdit({ f: "amount", line: l.key })} className="num min-h-12 rounded-lg pl-2 text-right font-bold underline decoration-dotted underline-offset-4">{e.amount === null ? "₹?" : fmt(e.amount)}</button>}
                {d.lines.length > 1 && <button type="button" aria-label={`${t("remove")} ${lname(l)}`} onClick={() => setD((o) => ({ ...o, lines: o.lines.filter((x) => x.key !== l.key) }))} className="grid size-11 place-items-center text-soft"><Trash2 size={20} /></button>}
              </div>
              {l.unsure && <p className="flex items-center gap-1 font-bold"><CircleAlert size={18} />{t("unsure")}</p>}
              {e.problem === "pickItem" && (
                <div className="mt-1"><p className="mb-2 font-bold text-due">{l.spoken && !matchName(l.spoken, books.skus, (s) => [s.hi, s.en, ...s.aliases]).length ? t("notInList", { name: l.spoken }) : t("whichItem")}</p>
                  <div className="flex flex-wrap gap-2">{l.candidates.slice(0, 6).map((id) => <Chip key={id} onClick={() => setLine(l.key, { skuId: id })}>{sku(books.skus.find((s) => s.id === id)!)}</Chip>)}<Chip onClick={() => setPick({ p: "sku", line: l.key })}>{t("allItems")}</Chip>{l.spoken && (d.kind === "sale" || d.kind === "stock") && <Chip onClick={() => setLine(l.key, { isNew: true, newUnit: "pc" })}>+ {t("addNew")}</Chip>}</div></div>
              )}
              {l.isNew && !stock && <div className="mt-1 flex flex-wrap items-center gap-2"><Tag>{t("newItem")}</Tag><Chip on={!e.newPrice} onClick={() => setEdit({ f: "price", line: l.key })}>{e.newPrice ? `${t("price")} ${fmt(e.newPrice)} ${t(perUnit(e.unit))}` : t("setPrice")}</Chip></div>}
              {e.problem === "expired" && <p className="font-bold text-due">{t("expiredBlock")}</p>}
              {e.problem === "qty" && d.kind === "loss" && <p className="font-bold text-due">{t("notEnough")}</p>}
              {e.short > 0 && e.sku && d.kind === "sale" && !e.problem && <p className="text-base text-soft">{t("beyondStock", { q: fmtQty(e.short, e.unit, lang) })}</p>}
              {stock && (
                <div className="mt-1 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    {l.isNew && <Tag>{t("newItem")}</Tag>}
                    <Chip onClick={() => setEdit({ f: "cost", line: l.key })}>{l.cost == null ? t("costUnknown") : `${t("cost")} ${fmt(l.cost)} ${t(perUnit(e.unit))}`}</Chip>
                    {l.isNew && <Chip on={!l.newPrice} onClick={() => setEdit({ f: "price", line: l.key })}>{l.newPrice ? `${t("price")} ${fmt(l.newPrice)}` : t("setPrice")}</Chip>}
                  </div>
                  {needsExpiry(e.sku) && <><p className="font-bold">{t("expiry")}{!l.expiry && `: ${t("notSet")}`}</p><ExpiryChips value={l.expiry} onPick={(v) => setLine(l.key, { expiry: v })} /></>}
                </div>
              )}
            </div>
          );
        })}
        {d.kind !== "payment" && d.kind !== "badDebt" && !out && !d.batchId && <button type="button" onClick={() => setPick({ p: "sku", line: null })} className="ledger-row flex min-h-14 w-full items-center gap-2 font-bold text-ink"><Plus />{t("addItem")}</button>}
        {(d.kind !== "stock" || ev.sum > 0) && (
          <button type="button" disabled={d.kind === "stock" || d.kind === "loss"} onClick={() => setEdit({ f: "total" })} className="flex w-full items-baseline justify-between py-3">
            <span className="text-xl font-bold">{d.kind === "loss" ? t("lossL") : t("total")}</span>
            <span className={`num text-5xl font-bold ${due ? "text-due" : d.kind === "stock" ? "text-ink" : "text-got"}`}>{fmt(ev.total)}</span>
          </button>
        )}
      </div>

      {ev.problems.includes("total") && <div className="mt-3 rounded-xl bg-due-bg p-3"><p className="mb-2 font-bold text-due">{t("totalDiffers", { a: fmt(ev.sum), b: fmt(d.total!) })}</p>
        <div className="flex gap-2"><Chip onClick={() => setD({ ...d, total: null })}>{t("useTotal", { a: fmt(ev.sum) })}</Chip><Chip onClick={() => setD({ ...d, lines: d.lines.length === 1 ? [{ ...d.lines[0], amount: d.total }] : d.lines, total: d.lines.length === 1 ? null : d.total })} disabled={d.lines.length !== 1}>{t("useTotal", { a: fmt(d.total!) })}</Chip></div></div>}

      {d.kind === "expense" && <div className="mt-3" data-need={d.expense ? undefined : ""}><p className="mb-2 font-bold">{t("whatExpense")}</p><div className="flex flex-wrap gap-2">{(["rent", "power", "salary", "transport", "other"] as const).map((x) => <Chip key={x} on={d.expense === x} onClick={() => setD({ ...d, expense: x })}>{t(`x_${x}`)}</Chip>)}</div></div>}
      {d.kind === "stock" && ev.sum > 0 && <div className="mt-3" data-need={ev.problems.includes("supplier") ? "" : undefined}><p className="mb-2 font-bold">{t("billPaid")}: {fmt(ev.sum)}{supplier && ` · ${supplier.name.replace("Demo: ", "")}`}</p><div className="flex flex-wrap gap-2">{(["cash", "upi", "udhaar"] as const).map((m) => <Chip key={m} on={d.rest === m} onClick={() => { setD({ ...d, rest: d.rest === m ? null : m }); if (m === "udhaar" && d.rest !== m && !d.supplierId) setPick({ p: "supplier" }); }}>{t(m === "udhaar" ? "owe" : m)}</Chip>)}<Chip onClick={() => setPick({ p: "supplier" })}>{t("whichSupplier")}</Chip></div></div>}
      {(d.kind === "sale" || d.kind === "payment" || out) && ev.total > 0 && (!askPay || !only("pay")) && (
        <div className="mt-3 space-y-2">
          {askPay && <p data-need="" className="font-bold">{t(out ? "paidBy" : "payHowPick")}</p>}
          <div className={`grid gap-2 ${d.kind === "sale" ? "grid-cols-3" : "grid-cols-2"}`}>
            {(d.kind === "sale" ? (["cash", "upi", "udhaar"] as const) : (["cash", "upi"] as const)).map((m) => {
              const I = PAY_ICON[m], on = ev.pay[m] > 0;
              return <button key={m} type="button" onClick={() => (split || d.cash !== null || d.upi !== null || d.udhaar !== null ? setEdit({ f: m }) : setD(withPayment(d, m)))} className={`flex min-h-20 flex-col items-center justify-center rounded-xl border-2 font-bold ${on ? (m === "udhaar" ? "border-due bg-due-bg text-due" : "border-got bg-got-bg text-got") : "border-rule bg-white text-soft"}`}><I size={22} />{t(m)}<span className="num">{on ? fmt(ev.pay[m]) : "–"}</span></button>;
            })}
          </div>
          {ev.problems.includes("mismatch") && <div className="rounded-xl bg-due-bg p-3"><p className="mb-2 font-bold text-due">{t("mismatch", { a: fmt(ev.pay.cash + ev.pay.upi + ev.pay.udhaar), b: fmt(ev.total) })}</p>
            <div className="flex flex-wrap gap-2"><Chip onClick={() => splitTo("cash")}>{t("restCash")}</Chip>{d.kind === "sale" && <Chip onClick={() => splitTo("udhaar")}>{t("restUdhaar")}</Chip>}</div></div>}
        </div>
      )}
      {d.kind === "sale" && ev.total > 0 && !split && d.cash === null && d.upi === null && d.udhaar === null && <button type="button" className="mt-1 min-h-14 w-full font-bold text-ink underline underline-offset-4" onClick={() => { setSplit(true); setEdit({ f: "cash" }); }}>{t("cash")} + {t("upi")} + {t("udhaar")}</button>}
      {d.kind === "loss" && <div className="mt-3" data-need={d.reason ? undefined : ""}><p className="mb-2 font-bold">{t("whyLoss")}</p><div className="flex flex-wrap gap-2">{(["expired", "damaged", "defective", "missing"] as LossReason[]).map((r) => <Chip key={r} on={d.reason === r} onClick={() => setD({ ...d, reason: r })}>{t(`r_${r}` as Key)}</Chip>)}</div></div>}

      </div>
      {pick && (
        <div>
          <Sheet nested title={pick.p === "sku" ? t("chooseItem") : pick.p === "supplier" ? t("whichSupplier") : t("who")} onClose={() => setPick(null)}>
            {pick.p === "sku" && (d.kind === "sale" || d.kind === "stock") && <div className="mb-4"><SayName label={t("addItemNew")} onName={(name) => { const ids = matchName(name, books.skus, (s) => [s.hi, s.en, ...s.aliases]), hit = ids.length === 1 ? { skuId: ids[0], isNew: false } : { skuId: undefined, isNew: !ids.length, newUnit: "pc" as const }; if (pick.line) setLine(pick.line, { spoken: name, candidates: ids, ...hit }); else setD((o) => ({ ...o, lines: [...o.lines, { key: newId(), spoken: name, candidates: ids, qty: null, amount: null, expiry: null, ...hit }] })); setPick(null); }} /></div>}
            {pick.p === "customer" && d.kind === "sale" && <div className="mb-4"><SayName label={t("addCustomer")} onName={(name) => { const ids = matchName(name, books.customers, (c) => [c.name, ...c.aliases]); setD({ ...d, customerId: ids.length === 1 ? ids[0] : undefined, customerName: name, customerCandidates: ids }); if (ids.length < 2) setPick(null); }} /></div>}
            {pick.p === "supplier" ? <div className="space-y-2"><SayName label={t("addSupplier")} onName={(name) => { const id = newId(); void db.distributors.add({ id, name, categories: [], demo: false }).then(() => { setD((o) => ({ ...o, supplierId: id })); setPick(null); }); }} />{dists.map((x) => <Btn key={x.id} className="w-full" onClick={() => { setD({ ...d, supplierId: x.id }); setPick(null); }}>{x.name.replace("Demo: ", "")}</Btn>)}</div> : pick.p === "sku" ? <SkuTiles onPick={(s) => {
              if (pick.line) setLine(pick.line, { skuId: s.id, isNew: false, qty: (() => { const l = d.lines.find((x) => x.key === pick.line)!; const was = books.skus.find((x) => x.id === l.skuId)?.unit ?? l.newUnit; return !was || was === s.unit ? l.qty : null; })() });
              else { const key = newId(); setD((o) => ({ ...o, lines: [...o.lines, { key, spoken: "", candidates: [], skuId: s.id, qty: null, amount: null, expiry: null }] })); setEdit({ f: "qty", line: key }); }
              setPick(null);
            }} /> : <CustomerTiles ids={d.customerCandidates} spoken={d.kind === "sale" ? d.customerName : undefined} onPick={(id) => { setD({ ...d, customerId: id }); setPick(null); }} onNew={(name) => { setD({ ...d, customerName: name, customerId: undefined, customerCandidates: [] }); setPick(null); }} />}
          </Sheet>
        </div>
      )}
      {edit && (() => {
        const done = () => setEdit(null);
        if ("line" in edit) {
          const e = ev.lines.find((l) => l.key === edit.line); if (!e) return null;
          const name = lname(d.lines.find((l) => l.key === edit.line)!);
          if (edit.f === "qty") return <NumPad title={`${name}: ${t("howMuch")}`} units={qtyUnits(e.unit, lang === "hi")} start={e.qty ? String(e.qty / basis(e.unit)) : ""} onClose={done} onOk={(n) => { setLine(edit.line, { qty: Math.round(n), amount: null }); done(); }} />;
          return <NumPad title={`${name}: ₹ ${edit.f === "amount" ? t("total") : `${t(edit.f === "cost" ? "cost" : "price")} ${t(perUnit(e.unit))}`}`} onClose={done} onOk={(n) => { const p = Math.round(n * 100); setLine(edit.line, edit.f === "amount" ? { amount: p } : edit.f === "cost" ? { cost: p } : { newPrice: p }); done(); }} />;
        }
        return <NumPad title={`₹ ${t(edit.f)}`} onClose={done} onOk={(n) => {
          const p = Math.round(n * 100);
          if (edit.f === "total") setD({ ...d, total: p });
          else { const f = edit.f; setD((o) => { const x = { ...o, [f]: p }; if (x.rest === f) x.rest = null; if (x.rest === null && split && f === "cash") x.rest = "udhaar"; return x; }); }
          done();
        }} />;
      })()}
    </Sheet>
  );
}

"use client";
import { useMemo, useState } from "react";
import { BadgePercent, ChevronRight, ClipboardList, PackagePlus, PackageX, Tag as TagIcon, Truck } from "lucide-react";
import { alertWindow, dailyDemand, daysLeft, emptyDraft, expiryAlerts, fefoOrder, isExpired, lowStock, newId, remaining, stockOf, suggestDiscount } from "@/lib/engine";
import { expiryText } from "@/lib/answers";
import { db } from "@/lib/db";
import { daysBetween, fmt, fmtQty } from "@/lib/money";
import type { Batch } from "@/lib/types";
import { useApp } from "./ctx";
import { Btn, Card, Chip, Empty, NumPad, SearchBox, Sheet, Tag } from "./ui";
import { searchHit } from "@/lib/match";
import { ExpiryChips, perUnit } from "./Pickers";
import { openMessage } from "./router";

export function Stock() {
  const { t, lang, books, sku, open, today } = useApp();
  const [f, setF] = useState<"all" | "low" | "exp">("all"), [q, setQ] = useState("");
  const { rows, low, exp } = useMemo(() => {
    const left = remaining(books.batches, books.txns);
    const low = new Map(lowStock(books, Date.now()).map((l) => [l.sku.id, l.days])), exp = new Set(expiryAlerts(books, today).map((a) => a.sku.id));
    return { low, exp, rows: books.skus.map((s) => ({ s, ...stockOf(s.id, books.batches, left, today) })) };
  }, [books, today]);
  const show = rows.filter((r) => searchHit(q, [r.s.hi, r.s.en, r.s.code, ...r.s.aliases])).filter((r) => f === "all" || (f === "low" ? low.has(r.s.id) : exp.has(r.s.id)));
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2"><Btn tone="ink" icon={<PackagePlus />} onClick={() => open({ k: "tap", kind: "stock" })}>{t("addStock")}</Btn><Btn icon={<ClipboardList />} onClick={() => open({ k: "orders" })}>{t("orderList")}</Btn></div>
      <SearchBox value={q} onChange={setQ} />
      <div className="grid grid-cols-3 gap-2 [&>button]:px-2"><Chip on={f === "all"} onClick={() => setF("all")}>{t("all")} {rows.length}</Chip><Chip on={f === "low"} onClick={() => setF("low")}>{t("low")} {low.size}</Chip><Chip on={f === "exp"} onClick={() => setF("exp")}>{t("expiring")} {exp.size}</Chip></div>
      {!show.length && <Empty>{t("noStock")}</Empty>}
      <ul className="soft grid overflow-hidden rounded-2xl bg-white xl:grid-cols-2 xl:gap-x-6 xl:px-3">{show.map((r) => <li key={r.s.id}><button type="button" onClick={() => open({ k: "sku", id: r.s.id })} className="ledger-row flex min-h-18 w-full items-center gap-2 px-3 py-2 text-left">
        <span className="min-w-0 flex-1"><b className="block leading-tight">{sku(r.s)}</b><span className="text-base text-soft">{fmt(r.s.price)} {t(perUnit(r.s.unit))}</span></span>
        <span className="text-right"><b className="num block">{r.good ? fmtQty(r.good, r.s.unit, lang) : t("outOfStock")}</b>{exp.has(r.s.id) ? <Tag tone="due">{t("expiring")}</Tag> : low.has(r.s.id) && <Tag>{t("low")}</Tag>}</span><ChevronRight className="shrink-0 text-soft" /></button></li>)}</ul>
    </div>
  );
}

export function SkuSheet({ id }: { id: string }) {
  const { t, lang, books, sku, today, open, owner, toast } = useApp();
  const [pad, setPad] = useState<"price" | Batch | null>(null), [exp, setExp] = useState<string | null>(null);
  const s = books.skus.find((x) => x.id === id);
  if (!s) return null;
  const left = remaining(books.batches, books.txns), st = stockOf(id, books.batches, left, today), dem = dailyDemand(id, books.txns, Date.now()), dl = daysLeft(st.good, dem);
  const list = fefoOrder(books.batches.filter((b) => b.skuId === id && (left.get(b.id) ?? 0) > 0));
  const lose = (b: Batch) => open({ k: "confirm", draft: { ...emptyDraft("loss", "tap"), batchId: b.id, reason: isExpired(b, today) ? "expired" : undefined, lines: [{ key: newId(), spoken: "", candidates: [], skuId: id, qty: left.get(b.id)!, amount: null }] } });
  return (
    <Sheet title={sku(s)} footer={<div className="flex gap-2"><Btn className="flex-1" icon={<Truck />} onClick={() => open({ k: "supplier", id })}>{t("reorder")}</Btn><Btn tone="ink" className="flex-1" icon={<PackagePlus />} onClick={() => open({ k: "tap", kind: "stock", skuId: id })}>{t("addStock")}</Btn></div>}>
      <div className="space-y-4">
        <section className="ledger rounded-2xl py-3 pr-4">
          <p className="num text-4xl font-bold text-ink">{st.good ? t("left", { q: fmtQty(st.good, s.unit, lang) }) : t("outOfStock")}</p>
          <dl className="mt-2 grid grid-cols-2 gap-y-1"><dt className="text-soft">{t("price")}</dt><dd className="num text-right font-bold">{fmt(s.price)} {t(perUnit(s.unit))}</dd><dt className="text-soft">{t("sold14")}</dt><dd className="num text-right font-bold">{fmtQty(s.unit === "pc" ? Math.round(dem * 10) / 10 : Math.round(dem / 10) * 10, s.unit, lang)}</dd><dt className="text-soft">{t("lasts")}</dt><dd className="num text-right font-bold">{dl === null ? "–" : t("days", { n: dl })}</dd><dt className="text-soft">{t("code")}</dt><dd className="text-right font-bold">{s.code}</dd></dl>
          {owner && <Btn className="mt-3 w-full" icon={<TagIcon size={20} />} onClick={() => setPad("price")}>{t("changePrice")}</Btn>}
        </section>
        <h3 className="text-xl font-bold">{t("batches")}</h3>
        {!list.length && <Empty>{t("outOfStock")}</Empty>}
        {list.map((b) => {
          const gone = isExpired(b, today), near = !gone && b.expiry && b.expiry !== "none" && daysBetween(today, b.expiry) <= alertWindow(s), sug = suggestDiscount(s.price, b.cost);
          return (
            <Card key={b.id} className={gone ? "border-2 border-due" : near ? "border-2 border-gold" : ""}>
              <div className="flex items-start justify-between gap-2"><b className="num text-2xl">{fmtQty(left.get(b.id)!, s.unit, lang)}</b><button type="button" onClick={() => setExp(exp === b.id ? null : b.id)} className={`min-h-12 text-right font-bold underline decoration-dotted underline-offset-4 ${gone ? "text-due" : ""}`}>{!b.expiry ? `${t("expiry")}: ${t("notSet")}` : b.expiry === "none" ? t("noExpiry") : expiryText(t, b.expiry, today)}</button></div>
              {owner && <button type="button" onClick={() => setPad(b)} className="min-h-12 text-soft underline decoration-dotted underline-offset-4">{b.cost === null ? t("setCost") : `${t("cost")} ${fmt(b.cost)}`}</button>}
              {exp === b.id && <div className="my-2"><ExpiryChips value={b.expiry} onPick={(v) => { void db.batches.update(b.id, { expiry: v }); setExp(null); }} /></div>}
              {b.discount !== null && !gone && <p className="mb-2 flex items-center justify-between gap-2"><Tag tone="got">{t("discountOn", { p: fmt(b.discount) })}</Tag><button type="button" className="min-h-12 font-bold text-soft" onClick={() => void db.batches.update(b.id, { discount: null })}>{t("discountOff")}</button></p>}
              {near && owner && b.discount === null && (sug !== null ? <Btn tone="gold" className="mb-2 w-full" icon={<BadgePercent />} onClick={() => void db.batches.update(b.id, { discount: sug }).then(() => toast(t("discountOn", { p: fmt(sug) })))}>{t("discountTo", { p: fmt(sug) })}</Btn> : <p className="mb-2 text-soft">{b.cost === null ? t("noDiscountUnknown") : t("noDiscount", { c: fmt(b.cost) })}</p>)}
              <Btn tone={gone ? "due" : "plain"} className="w-full" icon={<PackageX size={20} />} onClick={() => lose(b)}>{t("writeOff")}</Btn>
            </Card>
          );
        })}
      </div>
      {pad && <NumPad title={`₹ ${t(pad === "price" ? "price" : "cost")} ${t(perUnit(s.unit))}`} onClose={() => setPad(null)} onOk={(n) => { const p = Math.round(n * 100); if (pad === "price") void db.skus.update(id, { price: p }); else void db.batches.update(pad.id, { cost: p, discount: null }); setPad(null); }} />}
    </Sheet>
  );
}

export function SupplierSheet({ id }: { id: string }) {
  const app = useApp(), { t, books, sku, dists } = app;
  const s = books.skus.find((x) => x.id === id);
  if (!s) return null;
  const list = dists.filter((d) => d.categories.includes(s.category));
  return (
    <Sheet title={t("orderFrom", { item: sku(s) })}>
      <p className="mb-3 text-soft">{t("orderNote")}</p>
      {!list.length && <Empty>{t("noSupplier")}</Empty>}
      <div className="space-y-2">{list.map((d) => <Card key={d.id}><p className="mb-2 text-xl font-bold">{d.name.replace("Demo: ", "")} {d.demo && <Tag>{t("demo")}</Tag>}</p><Btn tone="ink" className="w-full" icon={<Truck />} onClick={() => { if (openMessage(app, "wa", d.phone, t("orderText", { item: sku(s) }))) void db.referrals.add({ id: newId(), at: Date.now(), distributorId: d.id, skuId: id }); }}>{t("reorder")} · WhatsApp</Btn></Card>)}</div>
    </Sheet>
  );
}

"use client";
import { useMemo, useState } from "react";
import { UserPlus } from "lucide-react";
import { addDays, fmt, fmtQty } from "@/lib/money";
import { balanceOf, dailyDemand, remaining, stockOf } from "@/lib/engine";
import type { Sku, Unit } from "@/lib/types";
import { useApp, type Key } from "./ctx";
import { Chip, NumPad } from "./ui";

export const perUnit = (u: Unit): Key => (u === "pc" ? "perPc" : u === "g" ? "perKg" : "perL");
export const qtyUnits = (u: Unit, hi: boolean) => u === "pc" ? [{ label: hi ? "पीस" : "pc", factor: 1 }]
  : u === "g" ? [{ label: hi ? "किलो" : "kg", factor: 1000 }, { label: hi ? "ग्राम" : "g", factor: 1 }]
  : [{ label: hi ? "लीटर" : "litre", factor: 1000 }, { label: hi ? "मिली" : "ml", factor: 1 }];
const HUE: Record<string, string> = { staples: "#f6e3b5", dairy: "#dcecff", bread: "#f7d9b9", snacks: "#ffe08a", biscuit: "#f3d2c1", drinks: "#d3f0ea", oil: "#fff0a8", masala: "#fbd0c4", other: "#e3e0f7" };

/** Items as tiles, best sellers first, so most taps need no scrolling. */
export function SkuTiles({ ids, onPick, badge, filter }: { ids?: string[]; filter?: (s: Sku) => boolean; onPick: (s: Sku) => void; badge?: (s: Sku) => string | undefined }) {
  const { books, lang, sku, t, today } = useApp();
  const list = useMemo(() => {
    const now = Date.now(), left = remaining(books.batches, books.txns);
    return books.skus.filter((s) => !ids?.length || ids.includes(s.id)).map((s) => ({ s, d: dailyDemand(s.id, books.txns, now) * s.price / (s.unit === "pc" ? 1 : 1000), q: stockOf(s.id, books.batches, left, today).good })).sort((a, b) => b.d - a.d);
  }, [books, ids, today]);
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      {list.filter(({ s }) => !filter || filter(s)).map(({ s, q }) => {
        const b = badge?.(s);
        return (
          <button key={s.id} type="button" onClick={() => onPick(s)} className={`relative flex min-h-24 flex-col justify-between rounded-xl border-2 p-3 text-left ${b ? "border-ink" : "border-transparent"}`} style={{ background: HUE[s.category] ?? HUE.other }}>
            <span className="font-bold leading-tight">{sku(s)}</span>
            <span className="text-base text-soft"><b className="num text-text">{fmt(s.price)}</b> {t(perUnit(s.unit))}<br />{t("left", { q: fmtQty(q, s.unit, lang) })}</span>
            {b && <span className="num absolute right-2 bottom-2 rounded-lg bg-ink px-2 text-lg font-bold text-white">{b}</span>}
          </button>
        );
      })}
    </div>
  );
}
export function CustomerTiles({ ids, spoken, onPick, onNew }: { ids?: string[]; spoken?: string; onPick: (id: string) => void; onNew?: (name: string) => void }) {
  const { books, cust, t } = useApp();
  const list = books.customers.map((c) => ({ c, b: balanceOf(c.id, books.txns) })).sort((x, y) => Number(ids?.includes(y.c.id) ?? 0) - Number(ids?.includes(x.c.id) ?? 0) || y.b - x.b);
  return (
    <div className="grid grid-cols-2 gap-2">
      {spoken && onNew && <button type="button" onClick={() => onNew(spoken)} className="col-span-2 flex min-h-14 items-center gap-2 rounded-xl bg-gold px-3 font-bold text-ink-deep"><UserPlus />{t("newCustomer", { name: spoken })}</button>}
      {list.map(({ c, b }) => <button key={c.id} type="button" onClick={() => onPick(c.id)} className="min-h-16 rounded-xl border-2 border-rule bg-white p-2 text-left"><b className="block leading-tight">{cust(c)}</b><span className="num text-base text-soft">{b > 0 ? fmt(b) : t("oweNothing")}</span></button>)}
    </div>
  );
}
export function ExpiryChips({ value, onPick }: { value?: string | null; onPick: (v: string) => void }) {
  const { t, today } = useApp();
  const [pad, setPad] = useState(false);
  const opts: [string, string][] = [[t("days", { n: 2 }), addDays(today, 2)], [t("months", { n: 1 }), addDays(today, 30)], [t("months", { n: 3 }), addDays(today, 91)], [t("months", { n: 6 }), addDays(today, 182)], [t("noExpiry"), "none"]];
  const known = opts.some(([, v]) => v === value);
  return (
    <div className="flex flex-wrap gap-2">
      {opts.map(([l, v]) => <Chip key={l} on={value === v} onClick={() => onPick(v)}>{l}</Chip>)}
      <Chip on={!!value && !known} onClick={() => setPad(true)}>{value && !known ? value.split("-").reverse().join("/") : t("days", { n: "…" })}</Chip>
      {pad && <NumPad title={t("expiry") + " · " + t("days", { n: "…" })} max={4} onClose={() => setPad(false)} onOk={(n) => { onPick(addDays(today, Math.round(n))); setPad(false); }} />}
    </div>
  );
}

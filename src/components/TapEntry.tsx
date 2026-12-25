"use client";
import { useState } from "react";
import { Minus, Plus } from "lucide-react";
import { emptyDraft, evaluate, newId } from "@/lib/engine";
import { fmt, fmtQty } from "@/lib/money";
import type { Draft, Sku } from "@/lib/types";
import { useApp, type Key } from "./ctx";
import { Btn, Chip, NumPad, SayName, SearchBox, Sheet } from "./ui";
import { matchName, searchHit } from "@/lib/match";
import { SkuTiles } from "./Pickers";
/** The order he thinks of his shelves in; anything else, and "other", comes last. */
const SHELF = ["staples", "oil", "masala", "dairy", "bread", "biscuit", "snacks", "drinks"];
const shelf = (c: string) => (SHELF.indexOf(c) + 1 || (c === "other" ? 99 : 50));
export function TapEntry({ kind, skuId }: { kind: "sale" | "stock"; skuId?: string }) {
  const { t, lang, books, open, sku } = useApp();
  const step = (s: Sku) => (s.unit === "pc" ? 1 : 500);
  const [cart, setCart] = useState<Record<string, number>>(() => { const s = books.skus.find((x) => x.id === skuId); return s ? { [s.id]: step(s) } : {}; }), [pad, setPad] = useState(false), [q, setQ] = useState(""), [last, setLast] = useState<string | null>(skuId ?? null), [cat, setCat] = useState("");
  const cats = [...new Set(books.skus.map((s) => s.category))].sort((a, b) => shelf(a) - shelf(b));
  const add = (s: Sku, n: number) => { setLast(s.id); setCart((c) => { const q = (c[s.id] ?? 0) + n * step(s); const x = { ...c }; if (q > 0) x[s.id] = q; else delete x[s.id]; return x; }); };
  const draft = (): Draft => ({ ...emptyDraft(kind, "tap"), lines: Object.entries(cart).map(([id, qty]) => ({ key: newId(), spoken: "", candidates: [], skuId: id, qty, amount: null, expiry: null })) });
  const n = Object.keys(cart).length, cur = books.skus.find((s) => s.id === last && cart[s.id]);
  return (
    <Sheet title={t(kind === "sale" ? "sale" : "stockIn")} footer={<div className="space-y-2">
      {cur && <div className="flex items-center gap-2"><b className="flex-1 leading-tight">{sku(cur)}</b><button type="button" aria-label="−" onClick={() => add(cur, -1)} className="grid size-14 place-items-center rounded-xl bg-desk text-ink"><Minus /></button><b className="num min-w-20 text-center">{fmtQty(cart[cur.id], cur.unit, lang)}</b><button type="button" aria-label="+" onClick={() => add(cur, 1)} className="grid size-14 place-items-center rounded-xl bg-desk text-ink"><Plus /></button></div>}
      <div className="flex gap-2">{kind === "sale" && <Btn className="flex-1" onClick={() => setPad(true)}>₹ {t("onlyAmount")}</Btn>}<Btn tone="got" className="flex-[2] text-xl" disabled={!n} onClick={() => open({ k: "confirm", draft: draft() })}>{t("next")}{kind === "sale" && n ? ` · ${fmt(evaluate(draft(), books).sum)}` : ""}</Btn></div>
    </div>}>
      <div className="mb-3 space-y-3"><SearchBox value={q} onChange={setQ} />{cats.length > 1 && <div className="flex gap-2 no-bar overflow-x-auto pb-1">{["", ...cats].map((c) => <Chip key={c} on={cat === c} onClick={() => setCat(c)}>{t(`c_${c || "all"}` as Key)}</Chip>)}</div>}{kind === "stock" && !skuId && <SayName label={t("addItemNew")} onName={(name) => { const hit = matchName(name, books.skus, (s) => [s.hi, s.en, ...s.aliases]); if (hit.length === 1) return add(books.skus.find((s) => s.id === hit[0])!, 1); const d = draft(); d.lines.push({ key: newId(), spoken: name, candidates: hit, qty: null, amount: null, expiry: null, isNew: true, newUnit: "pc", newPrice: null }); open({ k: "confirm", draft: d }); }} />}</div>
      <SkuTiles filter={(s) => (!cat || s.category === cat) && searchHit(q, [s.hi, s.en, ...s.aliases])} onPick={(s) => add(s, 1)} badge={(s) => (cart[s.id] ? fmtQty(cart[s.id], s.unit, lang) : undefined)} />
      {pad && <NumPad title={`₹ ${t("onlyAmount")}`} onClose={() => setPad(false)} onOk={(x) => open({ k: "confirm", draft: { ...emptyDraft("sale", "tap"), total: Math.round(x * 100) } })} />}
    </Sheet>
  );
}

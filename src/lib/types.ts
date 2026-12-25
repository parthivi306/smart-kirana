export type Unit = "g" | "ml" | "pc";
export type PayMode = "cash" | "upi" | "udhaar";
export type Actor = "owner" | "helper";
export type Source = "voice" | "photo" | "tap" | "demo";
export type LossReason = "expired" | "damaged" | "defective" | "missing" | "badDebt";
export type Lang = "hi" | "en";

/** price is integer paise per 1 kg, 1 litre or 1 piece */
export interface Sku {
  id: string; code: string; hi: string; en: string; aliases: string[];
  unit: Unit; price: number; category: string; barcode?: string;
}
/** cost and discount use the same basis as Sku.price. cost null = the owner has not told us. */
export interface Batch {
  id: string; skuId: string; txnId: string; qtyIn: number;
  cost: number | null; discount: number | null;
  /** YYYY-MM-DD, "none" = does not expire, null = not known yet */
  expiry: string | null; at: number;
}
export interface Alloc { batchId: string; qty: number; cost: number | null }
export interface TxnLine {
  skuId: string; qty: number; amount: number; allocs: Alloc[];
  /** quantity sold beyond recorded stock */
  short: number;
}
export type TxnType = "sale" | "stockIn" | "payment" | "stockLoss" | "badDebt" | "expense" | "supplierPay" | "reversal";
export type ExpenseKind = "rent" | "power" | "salary" | "transport" | "other";
/** End-of-day cash count. Kept apart from the ledger: it checks it, it does not change it. */
export interface Closing { id: string; at: number; day: string; opening: number; expected: number; counted: number }
export interface Txn {
  id: string; type: TxnType; at: number; recordedAt: number;
  total: number; cash: number; upi: number; udhaar: number;
  customerId?: string; supplierId?: string; expense?: ExpenseKind; reversesId?: string; reason?: LossReason;
  actor: Actor; source: Source; heard?: string; lines: TxnLine[];
}
export interface Customer {
  id: string; name: string; aliases: string[]; phone?: string; lang: Lang; promised?: string;
}
export interface Distributor { id: string; name: string; phone?: string; categories: string[]; demo: boolean }
export interface Clip {
  id: string; audio: Blob; at: number; prices: Record<string, number>;
  status: "queued" | "working" | "ready" | "failed"; tries: number; draft?: Draft; text?: string;
}
export interface OutboxItem {
  id: string; at: number; to: string; text: string; kind: "reminder" | "summary";
}
export interface Referral { id: string; at: number; distributorId: string; skuId: string }
export interface Settings {
  id: "main"; lang: Lang; onboarded: boolean; plan: "free" | "pro"; demo: boolean; demoPhone?: string;
  pin?: { hash: string; salt: string }; helperPin?: { hash: string; salt: string };
  voiceOn: boolean; lastJobs?: string; lastBackup?: number;
  shopName?: string; upiId?: string;
  /** Set when signed in. expired = the sign-in ran out and changes are waiting on the phone. */
  account?: { shopId: string; phone: string; expired?: boolean };
  /** how far this phone has read the online copy */
  cursor?: number; lastSync?: number; syncError?: boolean;
}
export interface LoanRequest { id: string; at: number; lender: string; amount: number; months: number; status: "demo" | "withdrawn" }

/** What a model (or the basic reader) saw or heard. No arithmetic in here. */
export interface Extraction {
  intent: "sale" | "stock" | "payment" | "loss" | "expense" | "question" | "unclear";
  customer: string | null;
  items: { name: string; qty: number | null; unit: "kg" | "g" | "l" | "ml" | "pc" | "dozen" | null; amount: number | null }[];
  total: number | null; cash: number | null; upi: number | null; udhaar: number | null;
  /** which mode takes whatever is left ("baaki udhaar") */
  rest: PayMode | null;
  lossReason: LossReason | null;
  expense: ExpenseKind | null;
  question: {
    topic: "sales" | "profit" | "loss" | "customer" | "totalUdhaar" | "reorder" | "expiring" | "stock" | "expense" | "top" | "other";
    period: "today" | "week" | "month";
  } | null;
}

export interface DraftLine {
  key: string; spoken: string; skuId?: string; candidates: string[];
  qty: number | null; amount: number | null;
  /** stock arrival only: cost per price basis, and expiry */
  cost?: number | null; expiry?: string | null;
  /** a brand new item, created on approval once a selling price is given */
  isNew?: boolean; newUnit?: Unit; newPrice?: number | null; unsure?: boolean;
}
export interface Draft {
  id: string; kind: "sale" | "stock" | "payment" | "loss" | "badDebt" | "expense" | "supplierPay";
  at: number; source: Source; heard: string; lines: DraftLine[];
  total: number | null; cash: number | null; upi: number | null; udhaar: number | null; rest: PayMode | null;
  customerId?: string; customerName?: string; customerCandidates?: string[];
  supplierId?: string; expense?: ExpenseKind;
  reason?: LossReason;
  /** prices at the moment of speaking, for entries recorded offline */
  prices?: Record<string, number>;
  /** forces the write-off onto one batch */
  batchId?: string;
}

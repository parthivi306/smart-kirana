"use client";
import { createContext, useContext } from "react";
import type { Books } from "@/lib/engine";
import type { Actor, Clip, Customer, Distributor, Draft, Lang, Settings, Sku } from "@/lib/types";
import type { Status } from "@/lib/voice";
import type { Key, T } from "@/i18n";

export type Sheet =
  | { k: "confirm"; draft: Draft; clipId?: string; sample?: boolean }
  | { k: "tap"; kind: "sale" | "stock"; skuId?: string } | { k: "snap" } | { k: "pending" }
  | { k: "customer"; id: string } | { k: "sku"; id: string } | { k: "supplier"; id: string }
  | { k: "txn"; id: string } | { k: "history" } | { k: "dayclose" } | { k: "orders" } | { k: "suppliers" } | { k: "supplierkhata"; id: string } | { k: "report" } | { k: "outbox" } | { k: "more" }
  | { k: "privacy" } | { k: "account"; start?: "signup" | "signin" | "reset" } | { k: "loan" } | { k: "upi"; amount?: number; customerId?: string };
export interface Ctx {
  t: T; lang: Lang; books: Books; settings: Settings; actor: Actor; owner: boolean; status: Status; online: boolean; wide: boolean; today: string; clips: Clip[]; dists: Distributor[];
  open(s: Sheet): void; close(): void; toast(msg: string, undoId?: string): void; say(text: string, force?: boolean): void;
  ask(q: string, onYes: () => void): void; lock(): void;
  sku(s: Sku): string; cust(c: Customer): string;
  /** Text to entry, question or "not clear". */
  handleText(text: string): Promise<void>;
  answers: { q: string; a: string }[]; go(tab: Tab): void;
}
export type Tab = "home" | "khata" | "stock" | "ask";
export const AppCtx = createContext<Ctx>(null!);
export const useApp = () => useContext(AppCtx);
export type { Key };

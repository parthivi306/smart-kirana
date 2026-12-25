import { z } from "zod";
const n = z.number().nullable();
const mode = z.enum(["cash", "upi", "udhaar"]);
export const ExtractionSchema = z.object({
  intent: z.enum(["sale", "stock", "payment", "loss", "expense", "question", "unclear"]),
  customer: z.string().nullable(),
  items: z.array(z.object({ name: z.string(), qty: n, unit: z.enum(["kg", "g", "l", "ml", "pc", "dozen"]).nullable(), amount: n })),
  total: n, cash: n, upi: n, udhaar: n, rest: mode.nullable(),
  lossReason: z.enum(["expired", "damaged", "defective", "missing", "badDebt"]).nullable(),
  expense: z.enum(["rent", "power", "salary", "transport", "other"]).nullable(),
  question: z.object({
    topic: z.enum(["sales", "profit", "loss", "customer", "totalUdhaar", "reorder", "expiring", "stock", "expense", "top", "other"]),
    period: z.enum(["today", "week", "month"]),
  }).nullable(),
});
export const PhotoSchema = z.object({
  rows: z.array(z.object({
    customer: z.string().nullable(), name: z.string(), qty: n,
    unit: z.enum(["kg", "g", "l", "ml", "pc", "dozen"]).nullable(),
    amount: n, expiry: z.string().nullable(), unsure: z.boolean(),
  })),
  date: z.string().nullable(),
});
export type PhotoResult = z.infer<typeof PhotoSchema>;

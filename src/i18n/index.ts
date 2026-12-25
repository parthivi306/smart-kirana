import type { Lang } from "@/lib/types";
import { en, type Strings } from "./en";
import { hi } from "./hi";
// To add a language: add a file like hi.ts, list it here and add its code to Lang in lib/types.ts.
export const LANGS: Record<Lang, Strings> = { hi, en };
export type Key = keyof Strings;
export type T = (key: Key, vars?: Record<string, string | number>) => string;
export const makeT = (lang: Lang): T => (key, vars = {}) => LANGS[lang][key].replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ""));

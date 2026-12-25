import type { Lang } from "@/lib/types";
import { en, type Strings } from "./en";
import { hi } from "./hi";
// To add a language: add a file like hi.ts, list it here and add its code to Lang in lib/types.ts.
export const LANGS: Record<Lang, Strings> = { hi, en };
export type Key = keyof Strings;
export type T = (key: Key, vars?: Record<string, string | number>) => string;
// "{entry|entries}" takes the first word when n is 1, else the second.
export const makeT = (lang: Lang): T => (key, vars = {}) => LANGS[lang][key].replace(/\{([^{}|]*)\|([^{}|]*)\}/g, (_, one, many) => (Number(vars.n) === 1 ? one : many)).replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ""));

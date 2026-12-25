// Names are matched on the phone, so the shop's item and customer lists never need to leave it.
const C: Record<string, string> = {
  क: "k", ख: "kh", ग: "g", घ: "gh", ङ: "n", च: "ch", छ: "chh", ज: "j", झ: "jh", ञ: "n", ट: "t", ठ: "th", ड: "d", ढ: "dh", ण: "n",
  त: "t", थ: "th", द: "d", ध: "dh", न: "n", प: "p", फ: "ph", ब: "b", भ: "bh", म: "m", य: "y", र: "r", ल: "l", व: "v", श: "sh", ष: "sh", स: "s", ह: "h", ळ: "l",
};
const V: Record<string, string> = { "ा": "a", "ि": "i", "ी": "i", "ु": "u", "ू": "u", "े": "e", "ै": "ai", "ो": "o", "ौ": "au", "ृ": "ri", "ॉ": "o", "ॅ": "e" };
const I: Record<string, string> = { अ: "a", आ: "a", इ: "i", ई: "i", उ: "u", ऊ: "u", ए: "e", ऐ: "ai", ओ: "o", औ: "au", ऋ: "ri", ऑ: "o" };

export function translit(s: string): string {
  let out = "";
  const ch = [...s.normalize("NFD").replace(/\u093c/g, "")];
  for (let i = 0; i < ch.length; i++) {
    const c = ch[i];
    if (C[c]) {
      out += C[c];
      const n = ch[i + 1];
      if (n && V[n] !== undefined) { out += V[n]; i++; }
      else if (n === "्") i++;
      else if (n && (C[n] || n === "ं" || n === "ँ")) out += "a";
    } else if (I[c]) out += I[c];
    else if (c === "ं" || c === "ँ") out += "n";
    else out += c;
  }
  return out;
}
/** Rough sound of a word, so "cheeni", "chini" and "चीनी" compare equal. */
export function sound(word: string): string {
  return translit(word.toLowerCase())
    .replace(/[^a-z0-9]/g, "")
    .replace(/ee/g, "i").replace(/oo/g, "u").replace(/aa/g, "a").replace(/w/g, "v").replace(/ph/g, "f")
    .replace(/z/g, "j").replace(/sh/g, "s").replace(/(.)\1+/g, "$1").replace(/ie$/, "i");
}
function near(a: string, b: string): boolean {
  if (a.length < 5 || b.length < 5 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, miss = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++miss > 1) return false;
    if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; }
  }
  return miss + (a.length - i) + (b.length - j) <= 1;
}
const NOISE = new Set(["ad", "in", "list", "to", "for", "please", "and", "my", "a", "me", "mein", "pe", "par", "likho", "likh", "karo", "write", "put", "entry", "khata", "account", "vala", "vali", "ka", "ki", "ke", "ji", "bhai", "packet", "paket", "the", "of", "bhaiya"]);
const words = (s: string) => s.split(/[\s,./()-]+/).map(sound).filter((w) => w && !NOISE.has(w));

/** Search box: every word typed or spoken must start some word of the name. */
export const searchHit = (query: string, names: string[]) => { const have = names.flatMap(words); return query.split(/\s+/).map(sound).filter(Boolean).every((w) => have.some((h) => h.startsWith(w))); };
/** Loose guesses to offer as chips when nothing matched well enough. */
export function suggestNames<T extends { id: string }>(query: string, list: T[], names: (t: T) => string[]): string[] {
  const q = words(query);
  return list.map((t) => { const have = names(t).flatMap(words); return { id: t.id, s: q.filter((w) => have.some((h) => h === w || near(h, w) || (w.length > 2 && h.startsWith(w)))).length }; })
    .filter((x) => x.s > 0).sort((a, b) => b.s - a.s).slice(0, 4).map((x) => x.id);
}
/** Ids of the best matches. More than one means "ask the owner". */
export function matchName<T extends { id: string }>(query: string, list: T[], names: (t: T) => string[]): string[] {
  const q = words(query);
  if (!q.length) return [];
  const scored = list.map((t) => {
    const have = new Set(names(t).flatMap(words));
    let hit = 0;
    for (const w of q) hit += have.has(w) ? 3 : [...have].some((h) => near(h, w)) ? 2 : 0;
    const exact = names(t).some((n) => words(n).join(" ") === q.join(" "));
    return { id: t.id, s: hit === 0 ? 0 : hit + (exact ? 1 : 0) };
  });
  const best = Math.max(0, ...scored.map((x) => x.s));
  // Two words of a name is enough, whatever else was said around it. Otherwise at of what was said has to match, otherwise it is probably something else.
  if (best < 6 && best < q.length * 1.5) return [];
  return scored.filter((x) => x.s === best).map((x) => x.id);
}

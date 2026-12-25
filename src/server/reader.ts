import type { Extraction, LossReason } from "@/lib/types";

/**
 * Basic reader: a small rule-based Hindi/Hinglish parser used when there is no Anthropic key
 * or the call fails. It covers everyday sentences only; anything it cannot place is left blank and asked for.
 */
const NUM: Record<string, number> = {};
const add = (n: number, s: string) => s.split(" ").forEach((w) => (NUM[w] = n));
([
  [1, "ek एक one"], [2, "do दो two"], [3, "teen tin तीन three"], [4, "char chaar चार four"], [5, "paanch panch पांच पाँच five"],
  [6, "chhe chah che छह छः छे six"], [7, "saat सात seven"], [8, "aath आठ eight"], [9, "nau नौ nine"], [10, "das dus दस ten"],
  [11, "gyarah ग्यारह"], [12, "barah baarah बारह"], [13, "terah तेरह"], [14, "chaudah चौदह"], [15, "pandrah पंद्रह पन्द्रह"],
  [16, "solah सोलह"], [17, "satrah सत्रह"], [18, "atharah अठारह"], [19, "unnis उन्नीस"], [20, "bees bis बीस twenty"],
  [21, "ikkis इक्कीस"], [22, "bais बाईस"], [24, "chaubis चौबीस"], [25, "pachis pachees पच्चीस"], [30, "tees tis तीस thirty"],
  [35, "paintis पैंतीस"], [40, "chalis chaalis चालीस forty"], [45, "paintalis पैंतालीस"], [50, "pachas pachaas पचास fifty"],
  [55, "pachpan पचपन"], [60, "saath साठ sixty"], [65, "painsath पैंसठ"], [70, "sattar सत्तर seventy"], [75, "pachhattar pachattar पचहत्तर"],
  [80, "assi अस्सी eighty"], [85, "pachasi पचासी"], [90, "nabbe नब्बे ninety"], [95, "pachanve पचानवे"],
] as [number, string][]).forEach(([n, s]) => add(n, s));

const WORDS: Record<string, string> = {};
const map = (to: string, s: string) => s.split(" ").forEach((w) => (WORDS[w] = to));
map("#kg", "kilo kg kilogram किलो किलोग्राम केजी"); map("#g", "gram gm g grams ग्राम"); map("#l", "litre liter ltr l लीटर लिटर"); map("#ml", "ml मिली एमएल");
map("#pc", "packet paket packets pc piece pieces peace पैकेट पीस नग dabba डब्बा bottle बोतल"); map("#dozen", "darjan dozen दर्जन");
map("#rs", "rupaye rupaya rupay rupee rupees rs ₹ रुपये रुपए रुपया रूपये रु"); map("#cash", "cash nakad naqad nagad कैश नकद नगद");
map("#upi", "upi paytm phonepe gpay यूपीआई पेटीएम फोनपे ऑनलाइन online"); map("#udhaar", "udhaar udhar udhari udhaari उधार उधारी");
map("#rest", "baaki baki बाकी बाक़ी बचा"); map("#of", "ka ki ke का की के"); map("#and", "aur और and , plus");
map("#ko", "ko को"); map("#ne", "ne ने"); map("#name", "naam nam नाम khate खाते khata खाता"); map("#goods", "saman samaan सामान maal माल total टोटल kul कुल");
map("#in", "aaya aayi aaye aya ayi आया आई आए आये kharida खरीदा mangaya मंगाया received stock स्टॉक");
map("#paid", "diye diya diyaa दिए दिये दिया jama जमा chukaya chukaye चुकाया चुकाए lautaye लौटाए paid"); 
map("#ask", "kitna kitne kitni kya kaun kaunsa kaunsi kaunse कौनसा कौनसी कौनसे kab कितना कितने कितनी क्या कौन कब how what");
map("half", "aadha adha aadhaa आधा half"); map("quarter", "paav pav pao पाव"); map("sawa", "sawa sava सवा"); map("dedh", "dedh dedh derh डेढ़ डेढ"); map("dhai", "dhai dhaai adhai ढाई अढ़ाई");
map("paune", "paune pauna पौने पौना"); map("sadhe", "sadhe saadhe साढ़े साढे"); map("sau", "sau सौ hundred"); map("hazaar", "hazaar hazar हज़ार हजार thousand");
map("#to", "to for from"); map("#udhaar", "credit"); map("#took", "took takes bought"); map("", "add in list the write put entry note on my account karo karna of sold sell gave jodo जोड़ो जोड़");
map("", "li pe par पे पर mein me में se से hai है hain हैं ho हो gaya gaye gayi गया गए गई ji जी likh likho लिख लिखो de den dena दे देना wala wali वाला वाली bhi भी please bhaiya भैया le liya लिया ले becha bika beche बेचा बिका बेचे sale bhai भाई the था थे naya नया nikla nikle nikli निकला निकले निकली hua hui huye hone हुआ हुई हुए होने kiya kiye किया किए");

const LOSS: [LossReason, RegExp][] = [
  ["expired", /expir|एक्सपायर|expiry|sad ga|सड़/], ["defective", /defect|kharab|ख़राब|खराब/],
  ["damaged", /toot|tut|tuta|टूट|phat|फट|damage|gir ga|गिर/], ["missing", /chori|gayab|missing|चोरी|गायब/],
];
const EXPENSE: ["rent" | "power" | "salary" | "transport" | "other", RegExp][] = [
  ["rent", /kiraya|kiraye|किराय|\brent\b/], ["power", /bijli|बिजली|electric/], ["salary", /tankhwa|tankha|pagar|salary|तनख|पगार|सैलरी|वेतन/],
  ["transport", /bhada|bhaada|भाड़ा|भाडा|transport|petrol|पेट्रोल|auto wal/], ["other", /kharch|खर्च|ख़र्च|expense/],
];
type Tok = { n?: number; t: string; raw: string; quarter?: boolean };

function tokenise(text: string): Tok[] {
  let s = text.toLowerCase().normalize("NFC").replace(/['’]s(?=[\s.,!?]|$)/g, "").replace(/[०-९]/g, (d) => String("०१२३४५६७८९".indexOf(d)));
  s = s.replace(/(\d),(?=\d{2,3}\b)/g, "$1").replace(/₹/g, " ₹ ").replace(/(\d)([a-z\u0900-\u097f])/g, "$1 $2").replace(/[।?!;:"'()]/g, " ").replace(/\.(?!\d)/g, " ").replace(/,/g, " , ");
  s = s.replace(/['’]s(?=\s|$)/g, "").replace(/\bparle[\s-]*(g|ji)\b/g, "parle").replace(/(^|\s)(ke|के)\s+(liye|lie|लिए|लिये)(?=\s|$)/g, "$1#for");
  // "likh do" is a request, not the number two.
  s = s.replace(/(likh|kar|de|daal|dal|laga|chadha|लिख|कर|दे|डाल|लगा|चढ़ा)\s+(do|दो|dena|देना|dijiye|दीजिए)(?=\s|$)/g, " ");
  const raw = s.split(/\s+/).filter(Boolean), out: Tok[] = [];
  const word = (w: string) => (WORDS[w] !== undefined ? WORDS[w] : w);
  let i = 0;
  const base = (): number | null => {
    const w = raw[i];
    if (w === undefined) return null;
    if (/^\d+(\.\d+)?$/.test(w)) { i++; return Number(w); }
    if (NUM[w] !== undefined) { i++; return NUM[w]; }
    return null;
  };
  const scale = (n: number) => {
    let total = 0, cur = n;
    for (;;) {
      const w = word(raw[i] ?? "");
      if (w === "hazaar") { total += cur * 1000; cur = 0; i++; }
      else if (w === "sau") { cur = (cur || 1) * 100; i++; }
      else if (cur >= 100 || total) { const at = i, r = base(); if (r === null) break; if (r >= 100) { i = at; break; } const nx = word(raw[i] ?? ""); if (nx === "sau") { cur += r * 100; i++; } else { cur += r; } }
      else break;
    }
    return total + cur;
  };
  while (i < raw.length) {
    const r = raw[i], w = word(r);
    if (w === "dedh" || w === "dhai") { i++; out.push({ n: scale(w === "dedh" ? 1.5 : 2.5), t: "#num", raw: r }); continue; }
    if (w === "sawa" || w === "paune" || w === "sadhe") {
      i++; const b = base(); const d = w === "sawa" ? 0.25 : w === "paune" ? -0.25 : 0.5;
      out.push({ n: scale(b === null ? 1 + d : b + d), t: "#num", raw: r }); continue;
    }
    if (w === "half" || w === "quarter") {
      i++; let n = w === "half" ? 0.5 : 0.25, quarter = w === "quarter";
      if (w === "half" && word(raw[i] ?? "") === "quarter") { n = 0.125; quarter = true; i++; }
      out.push({ n, t: "#num", raw: r, quarter }); continue;
    }
    if (w === "sau" || w === "hazaar") { out.push({ n: scale(1), t: "#num", raw: r }); continue; }
    const b = base();
    if (b !== null) {
      if (word(raw[i] ?? "") === "quarter") { i++; out.push({ n: b * 0.25, t: "#num", raw: r, quarter: true }); }
      else out.push({ n: scale(b), t: "#num", raw: r });
      continue;
    }
    i++;
    if (w !== "") out.push({ t: w, raw: r });
  }
  return out;
}

export function readBasic(text: string): Extraction {
  const x: Extraction = { intent: "unclear", customer: null, items: [], total: null, cash: null, upi: null, udhaar: null, rest: null, lossReason: null, expense: null, question: null };
  const low = text.toLowerCase();
  const tk = tokenise(text);
  const has = (t: string) => tk.some((k) => k.t === t);
  const isWord = (k?: Tok) => !!k && !k.t.startsWith("#");
  const loss = LOSS.find(([, re]) => re.test(low));

  // Who: "Sharma ji ke naam", "Ramesh ko", "Ramesh ne"
  let used = new Set<number>();
  for (let i = 0; i < tk.length && !x.customer; i++) {
    const mark = tk[i].t === "#ne" || tk[i].t === "#ko" || tk[i].t === "#for" || (tk[i].t === "#of" && ["#name", "#udhaar"].includes(tk[i + 1]?.t)) || (has("#ask") && tk[i].t === "#of");
    if (!mark) continue;
    let j = i - 1;
    while (j >= 0 && isWord(tk[j])) j--;
    if (j + 1 < i) {
      x.customer = tk.slice(j + 1, i).map((k) => k.raw).join(" ");
      for (let k = j + 1; k <= i; k++) used.add(k);
    }
  }

  // English order: "2 kg sugar to Sharma", "Ramesh paid 200 cash"
  if (!x.customer && !has("#ask")) {
    const i = tk.findIndex((k) => k.t === "#to"), p = tk.findIndex((k) => k.t === "#paid" || k.t === "#took");
    if (i >= 0 && isWord(tk[i + 1])) { let j = i + 1; while (isWord(tk[j])) j++; x.customer = tk.slice(i + 1, j).map((k) => k.raw.replace(/['’]s$/, "")).join(" "); for (let k = i; k < j; k++) used.add(k); }
    else if (p > 0 && tk.slice(0, p).every(isWord)) { x.customer = tk.slice(0, p).map((k) => k.raw).join(" "); for (let k = 0; k < p; k++) used.add(k); }
  }

  const spend = EXPENSE.find(([, re]) => re.test(low)), sum = tk.find((k) => k.n !== undefined);
  if (spend && sum && !has("#ask")) {
    const by = tk.find((k) => k.t === "#cash" || k.t === "#upi");
    return { ...x, intent: "expense", customer: null, expense: spend[0], total: sum.n!, rest: by ? (by.t.slice(1) as "cash") : null };
  }

  if (has("#ask")) {
    x.intent = "question";
    const period = /mahin|month|महीन/.test(low) ? "month" : /haft|week|हफ्|हफ़/.test(low) ? "week" : "today";
    const topic = /nuksaan|nuksan|loss|नुकसान|नुक़सान/.test(low) ? "loss"
      : /munafa|profit|fayda|मुनाफ|फायद|फ़ायद|bacha|बचत/.test(low) ? "profit"
      : /kharch|खर्च|ख़र्च|expense/.test(low) ? "expense"
      : /sabse|सबसे|\btop\b|\bbest\b/.test(low) ? "top"
      : /mangwa|mangana|order|मंगवा|मंगा|khatam|खत्म|ख़त्म/.test(low) ? "reorder"
      : /expir|एक्सपायर/.test(low) ? "expiring"
      : /kama|कमा|bikri|बिक्री|sale|bika|बिका|galla/.test(low) ? "sales"
      : has("#udhaar") || has("#rest") ? (x.customer && !/^(kul|total|sab|sabka|कुल|सब)/.test(x.customer) ? "customer" : "totalUdhaar")
      : /bacha|stock|स्टॉक|बचा|pada|पड़ा|kitn|कितन/.test(low) ? "stock" : "other";
    if (topic !== "customer") {
      if (topic === "stock") {
        const name = tk.filter((k) => isWord(k) && !/^(bacha|bachi|bache|बची|बचे|pada|बचा|पड़ा|abhi|अभी|aaj|आज)$/.test(k.raw)).map((k) => k.raw).join(" ");
        if (name) x.items.push({ name, qty: null, unit: null, amount: null });
      }
      x.customer = null;
    }
    x.question = { topic, period };
    return x;
  }

  let spare: string[] = [];
  const takeName = (from: number): [string, number] => {
    let j = from;
    while (j < tk.length && !used.has(j) && isWord(tk[j])) j++;
    return [tk.slice(from, j).map((k) => k.raw).join(" "), j];
  };
  let i = 0, plain: number | null = null;
  while (i < tk.length) {
    if (used.has(i)) { i++; continue; }
    const k = tk[i];
    if (k.t === "#rest") {
      const nxt = tk.slice(i + 1).find((q) => ["#cash", "#upi", "#udhaar"].includes(q.t));
      x.rest = nxt ? (nxt.t.slice(1) as "cash") : "udhaar"; if (nxt) { used.add(tk.indexOf(nxt)); }
      i++; continue;
    }
    if (k.t !== "#num") { if (isWord(k) && !loss?.[1].test(k.raw)) spare.push(k.raw); else if (k.t === "#and") spare = []; i++; continue; }
    // "total 100"
    if (tk[i - 1]?.t === "#goods" && ["total", "kul", "टोटल", "कुल"].includes(tk[i - 1].raw) && x.total === null) { x.total = k.n!; i += tk[i + 1]?.t === "#rs" ? 2 : 1; spare = []; continue; }
    let j = i + 1, unit = k.quarter ? "kg" : null, money = false;
    if (tk[j]?.t === "#rs") { money = true; j++; }
    const u = tk[j]?.t;
    if (!money && u && ["#kg", "#g", "#l", "#ml", "#pc", "#dozen"].includes(u)) { unit = u.slice(1); j++; }
    if ((!unit) && ["#cash", "#upi", "#udhaar"].includes(tk[j]?.t)) {
      const m = tk[j].t.slice(1) as "cash" | "upi" | "udhaar"; x[m] = (x[m] ?? 0) + k.n!; used.add(j); i = j + 1; spare = []; continue;
    }
    if (tk[j]?.t === "#of") j++;
    if (tk[j]?.t === "#goods" && !unit) { x.total = k.n!; i = j + 1; continue; }
    let [name, end] = takeName(j);
    if (loss && name) name = name.split(" ").filter((w) => !loss[1].test(w)).join(" ");
    if (!name && spare.length) name = spare.join(" ");
    spare = [];
    if (name) x.items.push({ name, qty: money ? null : k.n!, unit: money ? null : ((unit ?? "pc") as "pc"), amount: money ? k.n! : null });
    // "10 packet Maggi 120 rupaye" gives the price of the item just named
    else if (money && x.items.length && x.items.at(-1)!.amount === null && !has("#paid")) x.items.at(-1)!.amount = k.n!;
    else plain = k.n!;
    i = Math.max(end, j);
  }
  if (plain !== null && x.total === null) x.total = plain;
  const mode = tk.find((k, n) => !used.has(n) && ["#cash", "#upi", "#udhaar"].includes(k.t));
  const named = tk.some((k, n) => k.t === "#name" && n > 0);

  if (loss && x.items.length) { x.intent = "loss"; x.lossReason = loss[0]; x.customer = null; return x; }
  if (has("#in") && x.items.length) { x.intent = "stock"; x.customer = null; return x; }
  // "Sharma ji ne paanch sau UPI kiye": someone gave money and no goods were named
  if ((has("#paid") || (has("#ne") && !has("#goods") && plain === null && (x.cash !== null || x.upi !== null))) && !x.items.length && x.customer) {
    x.intent = "payment";
    const by = tk.find((k, n) => !used.has(n) && (k.t === "#cash" || k.t === "#upi"));
    if (by) x.rest = by.t.slice(1) as "cash";
    if (x.total === null) x.total = (x.cash ?? 0) + (x.upi ?? 0) + (x.udhaar ?? 0) || null;
    x.udhaar = null; if (x.rest === "udhaar") x.rest = null;
    return x;
  }
  if (x.items.length || x.total !== null || x.cash !== null || x.upi !== null || x.udhaar !== null) {
    x.intent = "sale";
    if (!x.items.length && x.total === null && x.rest === null) x.total = (x.cash ?? 0) + (x.upi ?? 0) + (x.udhaar ?? 0);
    else if (x.rest === null && x.cash === null && x.upi === null && x.udhaar === null) x.rest = mode ? (mode.t.slice(1) as "cash") : named ? "udhaar" : null;
  }
  return x;
}

// Made-up demo shop. Every name and number here is sample data, and the app says so on screen.
import { db } from "./db";
import { amountFor, addDays, basis, dayKey } from "./money";
import type { Batch, Customer, Distributor, Sku, Txn, Unit } from "./types";

type Row = [code: string, hi: string, en: string, aliases: string, unit: Unit, price: number, cost: number, cat: string, perDay: number, stock: [qty: number, expiresIn: number | null][]];
const R: Row[] = [
  ["AT01", "आटा खुला", "Loose atta", "aata atta wheat flour gehu", "g", 40, 33, "staples", 6000, [[42000, 60]]],
  ["CH01", "चीनी", "Sugar", "cheeni chini shakkar", "g", 45, 40, "staples", 4000, [[7000, null]]],
  ["CW01", "चावल", "Rice", "chawal rice", "g", 55, 46, "staples", 5000, [[60000, 200]]],
  ["BC01", "बासमती चावल", "Basmati rice", "basmati", "g", 110, 90, "staples", 800, [[14000, 300]]],
  ["DT01", "तूर दाल", "Toor dal", "arhar toor tuvar daal dal अरहर दाल", "g", 150, 130, "staples", 1500, [[11000, 150]]],
  ["DM01", "मूंग दाल", "Moong dal", "moong mung daal dal दाल", "g", 120, 102, "staples", 900, [[9000, 150]]],
  ["DC01", "चना दाल", "Chana dal", "chana daal dal दाल", "g", 90, 76, "staples", 900, [[1500, 120]]],
  ["BE01", "बेसन", "Besan", "besan gram flour", "g", 100, 84, "staples", 500, [[4500, 12]]],
  ["SO01", "सूजी", "Suji", "sooji suji rava", "g", 48, 39, "staples", 400, [[5000, 45]]],
  ["PO01", "पोहा", "Poha", "poha chivda", "g", 60, 49, "staples", 400, [[4000, 50]]],
  ["NM01", "टाटा नमक 1 किलो", "Tata Salt 1 kg", "namak tata salt नमक", "pc", 28, 24, "other", 3, [[24, null]]],
  ["TF01", "फॉर्च्यून तेल 1 लीटर", "Fortune oil 1 L", "fortune tel oil soyabean refined फॉर्च्यून फॉर्चून तेल", "pc", 155, 142, "oil", 3, [[5, 160]]],
  ["TS01", "सरसों तेल 1 लीटर", "Mustard oil 1 L", "sarson tel mustard dhara oil सरसों तेल", "pc", 170, 154, "oil", 2, [[16, 200]]],
  ["GH01", "अमूल घी 500 मिली", "Amul ghee 500 ml", "ghee ghi amul घी", "pc", 320, 292, "oil", 0.5, [[7, 180]]],
  ["DH01", "दूध पैकेट", "Milk packet", "doodh dudh milk amul दूध", "pc", 34, 32, "dairy", 18, [[14, 1]]],
  ["DA01", "दही", "Curd cup", "dahi curd दही", "pc", 25, 21, "dairy", 6, [[9, 1]]],
  ["PN01", "पनीर 200 ग्राम", "Paneer 200 g", "paneer पनीर", "pc", 90, 78, "dairy", 2, [[4, 3]]],
  ["BR01", "ब्रेड", "Bread", "bread double roti ब्रेड", "pc", 45, 39, "bread", 6, [[3, -1], [8, 2]]],
  ["PV01", "पाव", "Pav pack", "pav bun", "pc", 30, 24, "bread", 4, [[6, 1]]],
  ["MG01", "मैगी", "Maggi", "maggi noodles maggie मैगी", "pc", 14, 12, "snacks", 10, [[22, 40], [48, 140]]],
  ["PG01", "पारले-जी", "Parle-G", "parle g parleg biscuit बिस्कुट पारले", "pc", 10, 8.5, "biscuit", 12, [[60, 90]]],
  ["GD01", "गुड डे", "Good Day", "good day goodday biscuit बिस्कुट", "pc", 30, 25, "biscuit", 4, [[18, 9]]],
  ["MB01", "मारी बिस्कुट", "Marie biscuit", "marie mari biscuit बिस्कुट", "pc", 30, 25.5, "biscuit", 3, [[20, 70]]],
  ["LC01", "लेज़ चिप्स", "Lay's chips", "lays chips चिप्स", "pc", 20, 17, "snacks", 9, [[30, 35]]],
  ["KK01", "कुरकुरे", "Kurkure", "kurkure कुरकुरे", "pc", 20, 17, "snacks", 8, [[26, 14]]],
  ["HB01", "भुजिया 200 ग्राम", "Bhujia 200 g", "bhujia haldiram namkeen नमकीन", "pc", 55, 46, "snacks", 2, [[12, 80]]],
  ["CD01", "कोल्ड ड्रिंक", "Cold drink", "coke cola pepsi thanda colddrink कोक", "pc", 40, 34, "drinks", 7, [[24, 65]]],
  ["FR01", "फ्रूटी", "Frooti", "frooti maaza mango फ्रूटी", "pc", 20, 16.5, "drinks", 5, [[15, 6]]],
  ["CY01", "टाटा चाय 250 ग्राम", "Tata Tea 250 g", "chai chaipatti chaypatti tea चाय चायपत्ती", "pc", 140, 122, "other", 2, [[13, null]]],
  ["CF01", "नेसकैफे 50 ग्राम", "Nescafe 50 g", "coffee nescafe कॉफी", "pc", 180, 160, "other", 0.5, [[6, null]]],
  ["HL01", "हल्दी 100 ग्राम", "Turmeric 100 g", "haldi turmeric हल्दी", "pc", 35, 28, "masala", 2, [[15, 200]]],
  ["MR01", "लाल मिर्च 100 ग्राम", "Chilli powder 100 g", "mirch mirchi lal chilli मिर्च", "pc", 45, 36, "masala", 2, [[14, 200]]],
  ["GM01", "गरम मसाला", "Garam masala", "garam masala मसाला", "pc", 60, 50, "masala", 1, [[8, 180]]],
  ["SX01", "सर्फ एक्सेल 1 किलो", "Surf Excel 1 kg", "surf excel detergent sarf powder सर्फ", "pc", 150, 130, "other", 2, [[4, null]]],
  ["RN01", "रिन साबुन", "Rin bar", "rin bar sabun साबुन", "pc", 20, 16.5, "other", 4, [[30, null]]],
  ["LX01", "लक्स साबुन", "Lux soap", "lux sabun soap साबुन", "pc", 38, 32, "other", 4, [[17, null]]],
  ["CG01", "कोलगेट", "Colgate", "colgate toothpaste manjan कोलगेट", "pc", 65, 55, "other", 2, [[11, null]]],
  ["VM01", "विम बार", "Vim bar", "vim bartan विम", "pc", 20, 16, "other", 4, [[28, null]]],
  ["MM01", "मोमबत्ती", "Candle pack", "mombatti candle", "pc", 25, 19, "other", 1, [[9, null]]],
  ["AG01", "अगरबत्ती", "Agarbatti", "agarbatti incense", "pc", 30, 23, "other", 2, [[21, null]]],
];
const CUST: [string, string, string[], number, number | null, number][] = [
  // hindi name, english name, extra aliases, udhaar rupees, promised in n days, days since bought
  ["शर्मा जी", "Sharma", ["sharma"], 1240, -3, 24], ["रमेश", "Ramesh", ["ramesh"], 680, 0, 12], ["गीता दीदी", "Geeta", ["geeta", "gita"], 420, 4, 9],
  ["सलीम भाई", "Salim", ["salim", "saleem"], 1875, -9, 41], ["पिंकी", "Pinky", ["pinky", "pinki"], 150, null, 3], ["वर्मा जी", "Verma", ["verma", "varma"], 960, 7, 15],
  ["सुनीता", "Sunita", ["sunita"], 0, null, 6], ["गुप्ता जी", "Gupta", ["gupta"], 310, null, 5],
];

export async function seedDemo() {
  const now = Date.now(), today = dayKey(now);
  let r = 7; const rnd = () => ((r = (r * 1103515245 + 12345) % 2147483648) / 2147483648);
  const skus: Sku[] = [], batches: Batch[] = [], txns: Txn[] = [];
  const at = (daysAgo: number, hour: number, min: number) => {
    const d = new Date(now); d.setDate(d.getDate() - daysAgo); d.setHours(hour, min, 0, 0);
    return Math.min(d.getTime(), now - 60000);
  };
  const base = (o: Partial<Txn> & Pick<Txn, "id" | "type" | "at">): Txn => ({ recordedAt: o.at, total: 0, cash: 0, upi: 0, udhaar: 0, actor: "owner", source: "demo", lines: [], ...o });
  txns.push(base({ id: "d-open", type: "stockIn", at: at(30, 9, 0) }));

  const customers: Customer[] = CUST.map(([hi, en, al, , promised], i) => ({
    id: "c" + i, name: hi, aliases: [en, ...al], lang: "hi", promised: promised === null ? undefined : addDays(today, promised),
  }));
  const sold = new Map<string, number>(), costOf = new Map<string, number>();
  const line = (s: Sku, qty: number) => {
    sold.set(s.id, (sold.get(s.id) ?? 0) + qty);
    return { skuId: s.id, qty, amount: amountFor(s.price, qty, s.unit), allocs: [{ batchId: "old-" + s.id, qty, cost: costOf.get(s.id)! }], short: 0 };
  };
  for (const [code, hi, en, al, unit, price, cost, category] of R) {
    skus.push({ id: code, code, hi, en, aliases: al.split(" "), unit, price: Math.round(price * 100), category });
    costOf.set(code, Math.round(cost * 100));
  }
  // Two weeks of sales, so demand and "days left" have something to work from
  for (let day = 14; day >= 0; day--) {
    const hours = day === 0 ? Math.max(0, new Date(now).getHours() - 7) / 14 : 1;
    if (hours <= 0) continue;
    const pool: [Sku, number][] = R.map((row, i): [Sku, number] => {
      const per = row[8] * (0.7 + rnd() * 0.6) * Math.min(1, hours);
      return [skus[i], row[4] === "pc" ? Math.floor(per + rnd()) : Math.round(per / 250) * 250];
    }).filter(([, q]) => q > 0);
    pool.sort(() => rnd() - 0.5);
    let n = 0;
    while (pool.length) {
      const lines = pool.splice(0, 1 + Math.floor(rnd() * 3)).map(([s, q]) => line(s, q));
      const total = lines.reduce((a, l) => a + l.amount, 0), upi = rnd() < 0.45;
      const t = at(day, 7 + Math.floor(rnd() * 13 * Math.min(1, hours)), Math.floor(rnd() * 60));
      txns.push(base({ id: `d-${day}-${n++}`, type: "sale", at: t, total, cash: upi ? 0 : total, upi: upi ? total : 0, lines }));
    }
  }
  CUST.forEach(([, , , due, , ago], i) => {
    if (!due) return;
    const part = Math.round(due * 0.6), extra = 200;
    txns.push(base({ id: `u${i}a`, type: "sale", at: at(ago, 11, 10 + i), total: (part + extra) * 100, udhaar: (part + extra) * 100, customerId: "c" + i }));
    txns.push(base({ id: `u${i}b`, type: "sale", at: at(Math.ceil(ago / 2), 18, 5 + i), total: (due - part) * 100, udhaar: (due - part) * 100, customerId: "c" + i }));
    txns.push(base({ id: `u${i}c`, type: "payment", at: at(Math.ceil(ago / 3), 12, 30), total: extra * 100, cash: extra * 100, customerId: "c" + i }));
  });
  for (const row of R) {
    const id = row[0], cost = costOf.get(id)!;
    if (sold.get(id)) batches.push({ id: "old-" + id, skuId: id, txnId: "d-open", qtyIn: sold.get(id)!, cost, discount: null, expiry: row[9][0][1] === null ? "none" : addDays(today, 30), at: at(30, 9, 0) });
    row[9].forEach(([qtyIn, exp], k) => batches.push({ id: `b-${id}-${k}`, skuId: id, txnId: "d-open", qtyIn, cost, discount: null, expiry: exp === null ? "none" : addDays(today, exp), at: at(10 - k, 9, 0) }));
  }
  txns[0].total = batches.reduce((n, b) => n + Math.round((b.cost! * b.qtyIn) / basis(skus.find((s) => s.id === b.skuId)!.unit)), 0);
  // One write-off, so the loss view is not empty
  const dmg = skus.find((s) => s.id === "CD01")!;
  batches.push({ id: "old-dmg", skuId: "CD01", txnId: "d-open", qtyIn: 2, cost: 3400, discount: null, expiry: addDays(today, 30), at: at(30, 9, 0) });
  txns.push(base({ id: "d-loss", type: "stockLoss", at: at(2, 16, 0), total: 6800, reason: "damaged", lines: [{ skuId: dmg.id, qty: 2, amount: 6800, allocs: [{ batchId: "old-dmg", qty: 2, cost: 3400 }], short: 0 }] }));

  txns.push(base({ id: "d-exp1", type: "expense", at: at(4, 10, 0), total: 85000, cash: 85000, expense: "power" }));
  txns.push(base({ id: "d-exp2", type: "expense", at: at(1, 13, 0), total: 12000, cash: 12000, expense: "transport" }));
  txns.push(base({ id: "d-sup1", type: "stockIn", at: at(8, 10, 0), total: 640000, udhaar: 640000, supplierId: "w2" }));
  txns.push(base({ id: "d-sup2", type: "supplierPay", at: at(3, 17, 0), total: 250000, upi: 250000, supplierId: "w2" }));

  const distributors: Distributor[] = [
    { id: "w1", name: "Demo: Agrawal Anaaj Bhandar", categories: ["staples", "oil", "masala"], demo: true },
    { id: "w2", name: "Demo: City FMCG Agency", categories: ["snacks", "biscuit", "drinks", "other", "oil"], demo: true },
    { id: "w3", name: "Demo: Shree Dairy Supply", categories: ["dairy", "bread"], demo: true },
  ];
  await db.transaction("rw", [db.skus, db.batches, db.txns, db.customers, db.distributors, db.clips, db.outbox, db.referrals, db.closings], async () => {
    for (const t of [db.skus, db.batches, db.txns, db.customers, db.distributors, db.clips, db.outbox, db.referrals, db.closings]) await t.clear();
    await db.skus.bulkAdd(skus); await db.batches.bulkAdd(batches); await db.txns.bulkAdd(txns);
    await db.customers.bulkAdd(customers); await db.distributors.bulkAdd(distributors);
  });
}

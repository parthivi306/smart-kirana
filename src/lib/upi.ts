/** Standard UPI payment links, as read by any UPI app. We cannot see whether money arrived. */
export const validUpi = (s: string) => /^[\w.-]{2,}@[a-zA-Z]{2,}$/.test(s) && s.length <= 80;
export const HANDLES = ["ybl", "okaxis", "okhdfcbank", "oksbi", "paytm", "upi"];
export function upiLink(id: string, shop: string, paise?: number): string | null {
  if (!validUpi(id)) return null;
  const amount = paise && paise > 0 ? `&am=${(paise / 100).toFixed(2)}` : "";
  return `upi://pay?pa=${id}&pn=${encodeURIComponent(shop.slice(0, 40))}&cu=INR${amount}`;
}

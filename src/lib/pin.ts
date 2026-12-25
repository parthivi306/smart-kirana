// A screen lock, not encryption. Four digits can be guessed by anyone who copies the phone's data.
const hex = (b: ArrayBuffer | Uint8Array) => [...new Uint8Array(b as ArrayBuffer)].map((x) => x.toString(16).padStart(2, "0")).join("");
async function derive(pin: string, salt: string) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(pin), "PBKDF2", false, ["deriveBits"]);
  return hex(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", iterations: 100_000, salt: new TextEncoder().encode(salt) }, k, 256));
}
export async function hashPin(pin: string) { const salt = hex(crypto.getRandomValues(new Uint8Array(16))); return { salt, hash: await derive(pin, salt) }; }
export const checkPin = async (pin: string, s: { hash: string; salt: string }) => (await derive(pin, s.salt)) === s.hash;

import crypto from "node:crypto";

// No 0/O/1/I/L so codes can be typed from paper without confusion.
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";

/** Public verification code, e.g. "K7QM-3XPA-9TWE" (~74 bits). */
export function newVerifyCode(): string {
  const bytes = crypto.randomBytes(15);
  let s = "";
  for (const b of bytes) s += ALPHABET[b % ALPHABET.length];
  return `${s.slice(0, 5)}-${s.slice(5, 10)}-${s.slice(10, 15)}`;
}

export function normalizeVerifyCode(input: string): string {
  const s = input.toUpperCase().replace(/[^0-9A-Z]/g, "");
  return s.length === 15 ? `${s.slice(0, 5)}-${s.slice(5, 10)}-${s.slice(10, 15)}` : s;
}

/**
 * Signing links are "<signerId>.<hmac>". Only a random nonce is stored, so the same link can be
 * re-sent in reminders, a database leak alone cannot forge one, and changing the nonce revokes it.
 */
export const newLinkNonce = () => crypto.randomBytes(16).toString("hex");

export function signingToken(signerId: string, nonce: string, secret: string): string {
  const mac = crypto.createHmac("sha256", secret).update(`sign:${signerId}:${nonce}`).digest("base64url");
  return `${signerId}.${mac}`;
}

export function parseSigningToken(token: string): { signerId: string; mac: string } | null {
  const m = /^([a-z0-9]{10,40})\.([A-Za-z0-9_-]{43})$/.exec(token);
  return m ? { signerId: m[1], mac: m[2] } : null;
}

export function tokenMatches(token: string, signerId: string, nonce: string, secret: string): boolean {
  const expected = Buffer.from(signingToken(signerId, nonce, secret));
  const given = Buffer.from(token);
  return expected.length === given.length && crypto.timingSafeEqual(expected, given);
}

export function formatMoney(cents: number, currency: string): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(cents / 100);
}

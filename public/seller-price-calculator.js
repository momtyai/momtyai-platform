// Private pricing aid. The result is integer hundredths of a NEW Syrian pound,
// matching the existing product API. Do not store a USD-denominated listing.
const MAX_SYP_CENTS = 1_000_000_000n;
export const RATE_REVIEW_MS = 24 * 60 * 60 * 1000;
function decimal(value, places, max) {
  const input = String(value ?? '').trim()
    .replace(/[٠-٩]/g, char => String(char.charCodeAt(0) - 1632))
    .replace(/[۰-۹]/g, char => String(char.charCodeAt(0) - 1776))
    .replace(/٫/g, '.');
  if (!/^\d{1,8}(?:\.\d{1,6})?$/.test(input)) return null;
  const [whole, fraction = ''] = input.split('.');
  if (fraction.length > places) return null;
  const scaled = BigInt(whole) * 10n ** BigInt(places) + BigInt(fraction.padEnd(places,'0'));
  return scaled > 0n && scaled <= max ? scaled : null;
}
export function normalizeSellerRate(value) {
  const scaled = decimal(value,6,1_000_000_000_000n);
  if (scaled === null) return null;
  const raw = (scaled / 1_000_000n).toString() + '.' + (scaled % 1_000_000n).toString().padStart(6,'0');
  return raw.replace(/0+$/, '').replace(/\.$/, ''); // strip trailing decimal zeroes
}
export function calculateSellerSyp(usd, rate) {
  const usdCents = decimal(usd,2,100_000_000n);
  const rateMicros = decimal(rate,6,1_000_000_000_000n);
  if (usdCents===null || rateMicros===null) return null;
  const result = (usdCents * rateMicros + 500_000n) / 1_000_000n;
  if (result < 1n || result > MAX_SYP_CENTS) return null;
  return (result / 100n).toString() + '.' + (result % 100n).toString().padStart(2,'0');
}
export function sellerRateStatus(stored, now = Date.now()) {
  const rate = normalizeSellerRate(stored?.rate);
  const updatedAt = stored?.updatedAt;
  if (!rate || !Number.isSafeInteger(updatedAt) || updatedAt < 0 || updatedAt > now) return null;
  return { rate, updatedAt, stale: now - updatedAt >= RATE_REVIEW_MS };
}

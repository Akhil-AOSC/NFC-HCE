/** Pure helpers for the phone's identity (install id + readable device name). No React Native imports. */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export function isInstallId(value: unknown): value is string {
  return typeof value === 'string' && UUID_RE.test(value);
}

/** Fills `bytes` with random values: uses crypto.getRandomValues when the runtime has it. */
function randomBytes(count: number, random: () => number): Uint8Array {
  const bytes = new Uint8Array(count);
  const cryptoObj = (globalThis as { crypto?: { getRandomValues?: (a: Uint8Array) => Uint8Array } }).crypto;
  if (cryptoObj?.getRandomValues && random === Math.random) {
    cryptoObj.getRandomValues(bytes);
    return bytes;
  }
  for (let i = 0; i < count; i++) bytes[i] = Math.floor(random() * 256) & 0xff;
  return bytes;
}

/**
 * RFC 4122 version 4 UUID. The install id only identifies this app install (it is not a secret), so a
 * Math.random fallback is acceptable when the JS runtime has no crypto.getRandomValues.
 */
export function createInstallId(random: () => number = Math.random): string {
  const b = randomBytes(16, random);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const hex = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** e.g. { Brand: 'samsung', Model: 'SM-S911B' } -> "Samsung SM-S911B"; { Brand: 'google', Model: 'Pixel 8' } -> "Google Pixel 8". */
export function buildDeviceName(constants: { Brand?: unknown; Manufacturer?: unknown; Model?: unknown } | null | undefined): string {
  const clean = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  const brand = clean(constants?.Brand) || clean(constants?.Manufacturer);
  const model = clean(constants?.Model);
  if (!brand && !model) return 'Android phone';
  if (!brand) return model;
  const niceBrand = brand.charAt(0).toUpperCase() + brand.slice(1);
  if (!model) return niceBrand;
  return model.toLowerCase().startsWith(brand.toLowerCase()) ? model : `${niceBrand} ${model}`;
}

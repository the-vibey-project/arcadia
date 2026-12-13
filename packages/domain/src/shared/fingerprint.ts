// FNV-1a, 32-bit: a small deterministic hash for keys and seeds, never for security.

export function fnv1a(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** fnv1a as 8 hex digits. */
export const fingerprint = (text: string): string => fnv1a(text).toString(16).padStart(8, '0');

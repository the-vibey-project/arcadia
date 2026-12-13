// TypeScript port of `vibey_bootstrap.tokens` (Python-only, no npm distribution: a
// capability gap, so the family primitive is reimplemented here rather than replaced).
//
// Wire format, byte-for-byte with Python:
//   token   = base64url(payload_json) "." base64url(hmac_sha256(secret, payload_json))
//   payload = json.dumps(body, sort_keys=True, separators=(",", ":"))   # ensure_ascii=True
//   body    = {"exp": <unix seconds int>, "act": <action>, ...extra}
// Base64url is unpadded. Verification signs the decoded payload bytes as given, so tokens
// from either implementation verify in the other.
import type {
  ActionTokenSignerInterface,
  Clock,
  TokenBody,
  TokenValue,
} from './interfaces/action-token.interface';

export class InvalidActionToken extends Error {
  override readonly name = 'InvalidActionToken';
}

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });

export class ActionTokenSigner implements ActionTokenSignerInterface {
  readonly #secret: string;
  readonly #nowSeconds: Clock;

  constructor(secret: string, nowSeconds: Clock = () => Math.floor(Date.now() / 1000)) {
    if (!secret) throw new Error('secret must not be empty');
    this.#secret = secret;
    this.#nowSeconds = nowSeconds;
  }

  async issue(
    action: string,
    options: { ttlSeconds?: number; payload?: Record<string, TokenValue> } = {},
  ): Promise<string> {
    const ttl = Math.trunc(options.ttlSeconds ?? 24 * 60 * 60);
    const body: Record<string, TokenValue> = {
      exp: Math.trunc(this.#nowSeconds()) + ttl,
      act: action,
      ...options.payload,
    };
    const payload = encoder.encode(canonicalJson(body));
    const signature = await this.#sign(payload);
    return `${base64UrlEncode(payload)}.${base64UrlEncode(signature)}`;
  }

  async verify(token: string, expectedAction: string): Promise<TokenBody> {
    const parts = token.split('.');
    if (parts.length !== 2) throw new InvalidActionToken('malformed token: expected 2 sections');
    const [payloadPart = '', signaturePart = ''] = parts;
    const payload = base64UrlDecode(payloadPart);
    const provided = base64UrlDecode(signaturePart);

    const expected = await this.#sign(payload);
    if (!timingSafeEqual(provided, expected)) throw new InvalidActionToken('signature mismatch');

    let body: unknown;
    try {
      body = JSON.parse(decoder.decode(payload));
    } catch (error) {
      throw new InvalidActionToken(`payload not JSON: ${String(error)}`);
    }
    if (typeof body !== 'object' || body === null || Array.isArray(body)) {
      throw new InvalidActionToken('payload not a JSON object');
    }
    const record = body as Record<string, unknown>;
    if (record['act'] !== expectedAction) {
      throw new InvalidActionToken(`token not scoped to ${JSON.stringify(expectedAction)}`);
    }
    const exp = record['exp'];
    if (typeof exp !== 'number' || !Number.isInteger(exp) || exp < Math.trunc(this.#nowSeconds())) {
      throw new InvalidActionToken('token expired');
    }
    return record as TokenBody;
  }

  async #sign(data: Uint8Array<ArrayBuffer>): Promise<Uint8Array> {
    const key = await crypto.subtle.importKey(
      'raw',
      encoder.encode(this.#secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign'],
    );
    return new Uint8Array(await crypto.subtle.sign('HMAC', key, data));
  }
}

/**
 * Python's `json.dumps(sort_keys=True, separators=(",", ":"))` with its default
 * `ensure_ascii=True`: object keys sorted (recursively), no whitespace, and every
 * non-ASCII UTF-16 code unit written as a lowercase `\uXXXX` escape.
 * Values are limited to JSON-safe types; floats are refused because Python and
 * JavaScript print them differently (1.0 vs 1).
 */
export function canonicalJson(value: TokenValue): string {
  return asciiEscape(JSON.stringify(sortKeys(value)));
}

function sortKeys(value: TokenValue): TokenValue {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value !== null && typeof value === 'object') {
    const sorted: Record<string, TokenValue> = {};
    for (const key of Object.keys(value).sort(compareCodePoints)) {
      sorted[key] = sortKeys(value[key] as TokenValue);
    }
    return sorted;
  }
  if (typeof value === 'number' && !Number.isInteger(value)) {
    throw new TypeError('token payload numbers must be integers');
  }
  return value;
}

// Python sorts str keys by code point; JS's default sort compares UTF-16 code units.
// The two differ only for astral characters, so compare code points explicitly.
function compareCodePoints(a: string, b: string): number {
  // Fixed-width hex per code point turns numeric order into string order.
  const key = (s: string): string =>
    Array.from(s, (ch) => (ch.codePointAt(0) as number).toString(16).padStart(6, '0')).join('');
  return key(a) < key(b) ? -1 : 1; // object keys are unique, so never equal
}

function asciiEscape(json: string): string {
  // Python escapes every code unit outside printable ASCII (DEL included). Control
  // characters below 0x20 are already escaped identically by JSON.stringify.
  return json.replace(
    /[\u007f-\uffff]/g,
    (ch) => `\\u${ch.charCodeAt(0).toString(16).padStart(4, '0')}`,
  );
}

export function base64UrlEncode(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function base64UrlDecode(text: string): Uint8Array<ArrayBuffer> {
  if (!/^[A-Za-z0-9_-]*$/.test(text)) throw new InvalidActionToken('base64 decode failed');
  const padded =
    text.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (text.length % 4)) % 4);
  let binary: string;
  try {
    binary = atob(padded);
  } catch {
    throw new InvalidActionToken('base64 decode failed');
  }
  return Uint8Array.from(binary, (ch) => ch.charCodeAt(0));
}

/** Constant-time comparison of two byte arrays (length leaks; contents do not). */
export function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  let diff = a.length ^ b.length;
  const length = Math.max(a.length, b.length);
  for (let i = 0; i < length; i += 1) diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  return diff === 0;
}

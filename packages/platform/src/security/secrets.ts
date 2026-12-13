// Ports of vibey_bootstrap.logging.masking and the constant-time secret check.
import { timingSafeEqual } from '../tokens/action-token';

const encoder = new TextEncoder();
// eslint-disable-next-line no-control-regex -- stripping control characters is the point.
const CONTROL_CHARS = /[\x00-\x1f\x7f]/g;

/** Constant-time string comparison for shared secrets (webhook keys, admin tokens). */
export function compareSecrets(provided: string, expected: string): boolean {
  if (!expected) return false;
  return timingSafeEqual(encoder.encode(provided), encoder.encode(expected));
}

/** `***` plus the last four characters, as Python's `mask_api_key`. */
export function maskApiKey(secret: string | null | undefined): string {
  if (!secret || secret.length < 4) return '***';
  return `***${secret.slice(-4)}`;
}

/** `***` + last two chars of the local part + `@domain`, as Python's `mask_email_address`. */
export function maskEmail(email: string | null | undefined): string {
  if (!email) return '***';
  const cleaned = email.replace(CONTROL_CHARS, '');
  const at = cleaned.indexOf('@');
  if (at === -1) return '***';
  const local = cleaned.slice(0, at);
  const domain = cleaned.slice(at + 1);
  if (!domain) return '***';
  if (local.length <= 2) return `***@${domain}`;
  return `***${local.slice(-2)}@${domain}`;
}

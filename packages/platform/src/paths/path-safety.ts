// Port of vibey_bootstrap.path_safety. The importer uses it on every path it reads or
// writes, so a crafted manifest or archive entry can never escape content/.
import { relative, resolve, sep } from 'node:path';

// Bidi controls, zero-width marks, word joiner and BOM: U+200B-U+200F, U+202A-U+202E,
// U+2060-U+206F, U+FEFF. Stripped first so a visual spoof cannot hide later changes.
const BIDI_AND_INVISIBLE = /[\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g;
// eslint-disable-next-line no-control-regex -- control characters are forbidden in names.
const FORBIDDEN_FILENAME_CHARS = /[\\/:*?"<>|\x00-\x1f]/g;
export const MAX_SEGMENT_LEN = 64;

export function sanitizePathSegment(value: string, emptyPlaceholder = 'attachment'): string {
  let s = value.trim();
  if (!s) return emptyPlaceholder;
  s = s
    .replace(BIDI_AND_INVISIBLE, '')
    .replace(/\s+/g, '_')
    .replace(/-/g, '_')
    .replace(FORBIDDEN_FILENAME_CHARS, '_')
    .replace(/\.\./g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (s.length > MAX_SEGMENT_LEN) s = s.slice(0, MAX_SEGMENT_LEN).replace(/_+$/, '');
  return s || emptyPlaceholder;
}

/**
 * Resolves `raw` against `allowedRoot` and throws if the result leaves it.
 * Lexical, like `Path.resolve()` on a path that does not exist yet; callers that
 * follow symlinks must `realpath` both sides first.
 */
export function confineToRoot(raw: string, allowedRoot: string): string {
  const root = resolve(allowedRoot);
  const candidate = resolve(root, raw);
  // POSIX paths only (the importer runs on macOS/Linux CI; Workers use POSIX paths).
  const [first] = relative(root, candidate).split(sep);
  if (first === '..') {
    throw new RangeError(
      `path ${JSON.stringify(candidate)} escapes allowed root ${JSON.stringify(root)}`,
    );
  }
  return candidate;
}

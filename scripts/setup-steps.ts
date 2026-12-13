// The pure half of `npm run setup` (scripts/setup.ts): each function takes a file's text and
// returns the new text, so the guided setup can be run again safely and each step is tested
// (test/setup.test.ts). A field these functions cannot find is reported, never guessed: the
// operator's own edits to arcadia.config.ts and wrangler.jsonc are left as they are.

export interface SiteAnswers {
  readonly name: string;
  readonly origin: string;
  readonly ownerName: string;
  readonly seller: string;
  readonly governingLaw: string;
}

export interface Patched {
  readonly text: string;
  /** The fields that were not where the template keeps them, for the operator to set by hand. */
  readonly missed: readonly string[];
}

/** A string as a single-quoted TypeScript literal. */
const quote = (value: string) => `'${value.replaceAll('\\', '\\\\').replaceAll("'", "\\'")}'`;

/**
 * The two words of the wordmark, the second drawn in the first accent: a two-word name splits at
 * its first space, a one-word name near its middle ("arcadia" → "arc" + "adia").
 */
export function wordmarkOf(name: string): readonly [string, string] {
  const word = name.trim().toLowerCase();
  const space = word.indexOf(' ');
  if (space > 0) return [word.slice(0, space), word.slice(space + 1).replaceAll(' ', '')];
  const cut = Math.max(1, Math.ceil(word.length / 2) - 1);
  return [word.slice(0, cut), word.slice(cut)];
}

/** The site's basics written into arcadia.config.ts, leaving every other setting untouched. */
export function patchConfig(source: string, answers: SiteAnswers): Patched {
  const [first, second] = wordmarkOf(answers.name);
  const fields: readonly [string, RegExp, string][] = [
    ['name', /^( {2}name: ).*,$/m, quote(answers.name)],
    ['wordmark', /^( {2}wordmark: ).*,$/m, `[${quote(first)}, ${quote(second)}]`],
    ['origin', /^( {2}origin: ).*,$/m, quote(answers.origin)],
    ['owner', /^( {2}owner: ).*,$/m, `{ name: ${quote(answers.ownerName)} }`],
    ['legal.seller', /^( {4}seller: ).*,$/m, quote(answers.seller)],
    ['legal.governingLaw', /^( {4}governingLaw: ).*,$/m, quote(answers.governingLaw)],
  ];
  let text = source;
  const missed: string[] = [];
  for (const [field, pattern, value] of fields) {
    if (pattern.test(text))
      text = text.replace(pattern, (_line, lead: string) => `${lead}${value},`);
    else missed.push(field);
  }
  return { text, missed };
}

/** The current value of a top-level string setting in arcadia.config.ts, if it is a literal. */
export function configValue(source: string, field: string): string | undefined {
  // eslint-disable-next-line security/detect-non-literal-regexp -- field is one of setup's own names.
  const match = new RegExp(`^ {2,4}${field}: '((?:[^'\\\\]|\\\\.)*)',$`, 'm').exec(source);
  return match?.[1]?.replaceAll("\\'", "'").replaceAll('\\\\', '\\');
}

/** The host of an https address, or undefined when it is not one. */
export function hostOf(origin: string): string | undefined {
  try {
    const url = new URL(origin);
    return url.protocol === 'https:' && url.pathname === '/' && !url.search && !url.hash
      ? url.host
      : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The production and preview custom domains, and the D1 database ids once they exist, written into
 * wrangler.jsonc. Production's route and database come first in the file, preview's second.
 */
export function patchWrangler(
  source: string,
  hosts: { readonly production: string; readonly preview: string },
  databaseIds: {
    readonly production?: string | undefined;
    readonly preview?: string | undefined;
  } = {},
): Patched {
  const missed: string[] = [];
  let text = source;
  const replaceNth = (pattern: RegExp, nth: number, value: string, field: string) => {
    if ((text.match(pattern)?.length ?? 0) < nth) {
      missed.push(field);
      return;
    }
    let seen = 0;
    text = text.replace(pattern, (whole, lead: string, tail: string) => {
      seen += 1;
      return seen === nth ? `${lead}${value}${tail}` : whole;
    });
  };
  const route = /("pattern": ")[^"]*(")/g;
  replaceNth(route, 1, hosts.production, 'routes (production)');
  replaceNth(route, 2, hosts.preview, 'routes (preview)');
  const id = /("database_id": ")[^"]*(")/g;
  if (databaseIds.production) replaceNth(id, 1, databaseIds.production, 'database_id (production)');
  if (databaseIds.preview) replaceNth(id, 2, databaseIds.preview, 'database_id (preview)');
  return { text, missed };
}

/** The database id `wrangler d1 create` printed, in either of the formats it has used. */
export function parseDatabaseId(output: string): string | undefined {
  return /database_id["\s]*[:=]\s*"([0-9a-f-]{36})"/.exec(output)?.[1];
}

/**
 * .dev.vars from its example, with each placeholder secret replaced by a fresh random value
 * (`secret()` makes one). Values already in an existing .dev.vars are kept, so a re-run never
 * signs anyone out or changes a key the operator pasted in.
 */
export function fillDevVars(example: string, existing: string | undefined, secret: () => string) {
  const kept = new Map<string, string>();
  for (const line of (existing ?? '').split('\n')) {
    const match = /^([A-Z0-9_]+)=(.*)$/.exec(line);
    if (match?.[1] && match[2] !== undefined) kept.set(match[1], match[2]);
  }
  return example
    .split('\n')
    .map((line) => {
      const match = /^([A-Z0-9_]+)=(.*)$/.exec(line);
      if (!match?.[1]) return line;
      const name = match[1];
      const previous = kept.get(name);
      if (previous !== undefined && previous !== '' && !previous.startsWith('generate-with')) {
        return `${name}=${previous}`;
      }
      return match[2]?.startsWith('generate-with') ? `${name}=${secret()}` : line;
    })
    .join('\n');
}

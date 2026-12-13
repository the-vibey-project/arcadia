// An author's drives often hold teaching material next to personal, legal, medical and
// financial folders. The importer only reads the paths in content/sources/catalog.yaml, and
// this policy refuses any of those that sit in (or are named like) a private folder, so a
// careless catalog edit fails loudly instead of staging something that must never ship.
import type {
  CatalogViolation,
  SourceCatalogPolicyInterface,
} from './interfaces/source-catalog-policy.interface';

/** Folder names that hold private material. Matched per path segment, as a whole word. */
export const DENIED_FOLDERS: readonly string[] = [
  'Clients',
  'Court',
  'Finance',
  'Financial',
  'Health',
  'Legal',
  'Medical',
  'Personal',
  'Photos',
  'Private',
  'Taxes',
  'Work',
];

const escape = (word: string) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// "Work" or "Work Files" is denied; "workbook" and "a-return-to-what-worked" are not.
const deniedSegment = (folders: readonly string[]) =>
  // eslint-disable-next-line security/detect-non-literal-regexp -- built from escaped folder names.
  new RegExp(`^(?:${folders.map(escape).join('|')})(?![\\p{L}\\p{N}])`, 'iu');
// A résumé can sit anywhere, under any folder name ("presumed" is not one).
const RESUME = /(?:^|[^\p{L}])r[eé]sum[eé](?!\p{L})/iu;

export class SourceCatalogPolicy implements SourceCatalogPolicyInterface {
  readonly #denied: RegExp;

  /** moreFolders: the site's own additions to DENIED_FOLDERS (sources.deniedFolders). */
  constructor(moreFolders: readonly string[] = []) {
    this.#denied = deniedSegment([...DENIED_FOLDERS, ...moreFolders]);
  }

  violations(paths: readonly string[]): CatalogViolation[] {
    const found: CatalogViolation[] = [];
    for (const path of paths) {
      const reason = this.#reason(path);
      if (reason) found.push({ path, reason });
    }
    return found;
  }

  assertAllowed(paths: readonly string[]): void {
    const found = this.violations(paths);
    if (found.length > 0) {
      const lines = found.map((v) => `  ${v.path}: ${v.reason}`).join('\n');
      throw new RangeError(`catalog paths refused by the privacy guard:\n${lines}`);
    }
  }

  #reason(path: string): string | undefined {
    const segments = path.split('/').filter(Boolean);
    if (segments.includes('..')) return 'climbs out of its folder with ".."';
    const denied = segments.find((s) => this.#denied.test(s));
    if (denied) return `"${denied}" is a private folder`;
    if (segments.some((s) => RESUME.test(s))) return 'looks like a résumé';
    return undefined;
  }
}

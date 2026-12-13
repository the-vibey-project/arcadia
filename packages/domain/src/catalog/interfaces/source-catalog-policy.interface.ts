export interface CatalogViolation {
  readonly path: string;
  readonly reason: string;
}

/**
 * The privacy guard in front of `arcadia stage`. Every path the importer would read (the
 * catalog's folders and each file inside them) passes through it before anything is copied.
 */
export interface SourceCatalogPolicyInterface {
  violations(paths: readonly string[]): CatalogViolation[];
  /** Throws a `RangeError` listing every violation, or returns quietly. */
  assertAllowed(paths: readonly string[]): void;
}

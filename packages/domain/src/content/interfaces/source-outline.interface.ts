import type { SourceDocument } from './segmentation.interface';

/**
 * Reshapes a source before it is segmented, for a course cut from a larger work.
 * `promoteKeys` names files (by source key) whose headings move up one level: a paper with
 * one `#` title over its `##` sections gets a chapter per section. `omit` drops sections
 * by heading, each with everything beneath it.
 */
export interface OutlineRules {
  readonly promoteKeys?: readonly string[];
  readonly omit?: readonly string[];
}

export interface SourceOutlineInterface {
  /** Throws when an omitted heading matches no section, so a typo cannot pass unseen. */
  apply(document: SourceDocument, rules: OutlineRules): SourceDocument;
}

import type { Section } from '@arcadia/domain';

/** Splits Markdown into heading sections, the shape every reader hands the domain. */
export interface MarkdownSectionParserInterface {
  /**
   * @param sourceKey stamped on every section, when the source is one file of many.
   * @param untitled the heading for text that comes before the first heading.
   */
  parse(markdown: string, sourceKey?: string, untitled?: string): Section[];
}

/** Matches file names against catalog globs (`*`, `?`, `[0-9]`, `[!x]`). */
export interface GlobMatcherInterface {
  matches(name: string, pattern: string): boolean;
}

/** Turns pandoc's Markdown of an EPUB into the plain manuscript Markdown the parser expects. */
export interface EpubMarkdownCleanerInterface {
  clean(markdown: string): string;
}

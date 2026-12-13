import type { Section } from './segmentation.interface';

/** One essay of a collection: its own title, its tags in the writer's order, its Markdown. */
export interface CollectionEntry {
  readonly title: string;
  readonly tags: readonly string[];
  readonly body: string;
}

/**
 * A chapter of a themed collection. It claims every entry whose first claimed tag is one
 * of `tags`; a theme with no tags takes whatever no other theme claims.
 */
export interface Theme {
  readonly title: string;
  readonly tags?: readonly string[];
}

export interface ThemedCollectionInterface {
  /** Themes become chapters (depth 1) and entries their lessons (depth 2), in order. */
  arrange(entries: readonly CollectionEntry[]): Section[];
}

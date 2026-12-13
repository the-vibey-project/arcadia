// Arranges a collection of standalone essays into a course: each theme is a chapter and
// each essay one lesson. An essay belongs to the first theme that claims one of its tags,
// read in the writer's own tag order, so its leading tag decides. Within a theme, essays
// are ordered by title. An essay keeps its own `##` headings inside its lesson, so the
// lesson's heading levels and its slides stay as the writer made them.
import type { Section } from './interfaces/segmentation.interface';
import type {
  CollectionEntry,
  Theme,
  ThemedCollectionInterface,
} from './interfaces/themed-collection.interface';

const byTitle = (a: CollectionEntry, b: CollectionEntry) =>
  a.title.localeCompare(b.title, 'en', { numeric: true, sensitivity: 'base' });

export class ThemedCollection implements ThemedCollectionInterface {
  readonly #themes: readonly Theme[];
  readonly #catchAll: number;

  constructor(themes: readonly Theme[]) {
    if (themes.length === 0) throw new RangeError('a themed collection needs at least one theme');
    const open = themes.flatMap((t, i) => (t.tags === undefined || t.tags.length === 0 ? [i] : []));
    if (open.length > 1) throw new RangeError('only one theme may leave its tags out');
    this.#themes = themes;
    this.#catchAll = open[0] ?? -1;
  }

  arrange(entries: readonly CollectionEntry[]): Section[] {
    const members: CollectionEntry[][] = this.#themes.map(() => []);
    const unplaced: string[] = [];
    for (const entry of entries) {
      const at = this.#themeOf(entry);
      if (at === -1) unplaced.push(entry.title);
      else (members[at] as CollectionEntry[]).push(entry);
    }
    // An essay with nowhere to go is a configuration gap, so it fails loudly.
    if (unplaced.length > 0) {
      throw new RangeError(`no theme claims: ${unplaced.join('; ')}`);
    }
    return this.#themes.flatMap((theme, i) => {
      const essays = [...(members[i] as CollectionEntry[])].sort(byTitle);
      if (essays.length === 0) return [];
      return [
        { depth: 1, heading: theme.title, body: '' },
        ...essays.map((e) => ({ depth: 2, heading: e.title, body: e.body.trim() })),
      ];
    });
  }

  #themeOf(entry: CollectionEntry): number {
    for (const tag of entry.tags) {
      const at = this.#themes.findIndex((t) => t.tags?.includes(tag) === true);
      if (at !== -1) return at;
    }
    return this.#catchAll;
  }
}

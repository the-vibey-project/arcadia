// The media index the Worker consults: built from media.json entries compiled into the
// site at build time, so finding a chapter's audio costs no storage read.
import type { MediaEntry, MediaIndexInterface } from '@arcadia/application';

export class CatalogMediaIndex implements MediaIndexInterface {
  readonly #entries: Map<string, MediaEntry>;

  constructor(items: readonly MediaEntry[]) {
    this.#entries = new Map(items.map((item) => [item.lessonId, item]));
  }

  find(lessonId: string): MediaEntry | undefined {
    return this.#entries.get(lessonId);
  }
}

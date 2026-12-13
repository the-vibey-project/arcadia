/** One heading and the Markdown under it, up to the next heading of any depth. */
export interface Section {
  /** 1 for `#`, 2 for `##`, and so on. */
  readonly depth: number;
  readonly heading: string;
  readonly body: string;
  /**
   * Where the section came from, when the source is split across files (`01` for
   * `01_Chapter One.md`). A chapter takes the key of its heading; audio aligns on it.
   */
  readonly sourceKey?: string;
}

export interface SourceDocument {
  readonly bookSlug: string;
  /** Sections in document order, as the importer's reader produced them. */
  readonly sections: readonly Section[];
}

export interface Lesson {
  /** Stable across re-imports while headings are unchanged: `book/chapter/lesson`. */
  readonly id: string;
  readonly index: number;
  readonly title: string;
  readonly body: string;
  readonly words: number;
  readonly minutes: number;
}

export interface Chapter {
  readonly id: string;
  /** 0-based; chapter 0 is the free sample by default. */
  readonly index: number;
  readonly title: string;
  readonly lessons: readonly Lesson[];
  /** The `sourceKey` of the section that opened the chapter, if the reader set one. */
  readonly sourceKey?: string;
}

export interface SegmentationOptions {
  /** Headings at or above this depth start a chapter. Default 1. */
  readonly chapterDepth?: number;
  /** Lessons shorter than this merge into a neighbour. Default 300. */
  readonly minWords?: number;
  /** Lessons longer than this split at paragraph breaks (never inside code). Default 1500. */
  readonly maxWords?: number;
  /** Reading speed for `minutes`. Default 230. */
  readonly wordsPerMinute?: number;
}

export interface SegmentationPolicyInterface {
  segment(document: SourceDocument): Chapter[];
}

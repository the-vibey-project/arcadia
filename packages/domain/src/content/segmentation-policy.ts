// Turns a book's heading tree into chapters of 5-10 minute lessons.
//
// Why these rules: segmenting a long text into learner-paced chunks improves retention and
// transfer (Mayer's segmenting principle; a meta-analysis of 56 studies), and video and
// reading engagement both fall off past roughly six minutes. So: one lesson per section,
// short sections merged, long ones split, and code blocks never cut in half.
import { Slugger } from './slugger';
import type {
  Chapter,
  Lesson,
  Section,
  SegmentationOptions,
  SegmentationPolicyInterface,
  SourceDocument,
} from './interfaces/segmentation.interface';

interface ChapterGroup {
  title: string;
  sourceKey: string | undefined;
  sections: Section[];
}

interface Draft {
  title: string;
  body: string;
}

const FENCE = /^\s*(```|~~~)/;

export class SegmentationPolicy implements SegmentationPolicyInterface {
  readonly #chapterDepth: number;
  readonly #minWords: number;
  readonly #maxWords: number;
  readonly #wordsPerMinute: number;

  constructor(options: SegmentationOptions = {}) {
    this.#chapterDepth = options.chapterDepth ?? 1;
    this.#minWords = options.minWords ?? 300;
    this.#maxWords = options.maxWords ?? 1500;
    this.#wordsPerMinute = options.wordsPerMinute ?? 230;
    if (this.#minWords > this.#maxWords) throw new RangeError('minWords must not exceed maxWords');
  }

  segment(document: SourceDocument): Chapter[] {
    const bookSlug = Slugger.slugify(document.bookSlug, 'book');
    const chapterSlugs = new Slugger();
    const groups = this.#groupIntoChapters(document.sections);

    return groups.map((group, index) => {
      const chapterSlug = chapterSlugs.unique(group.title, `chapter-${index + 1}`);
      const lessonSlugs = new Slugger();
      const drafts = this.#split(this.#merge(this.#candidates(group.sections)));
      const lessons: Lesson[] = drafts.map((draft, lessonIndex) => {
        const words = SegmentationPolicy.countWords(draft.body);
        return {
          id: `${bookSlug}/${chapterSlug}/${lessonSlugs.unique(draft.title, `lesson-${lessonIndex + 1}`)}`,
          index: lessonIndex,
          title: draft.title,
          body: draft.body.trim(),
          words,
          minutes: Math.max(1, Math.ceil(words / this.#wordsPerMinute)),
        };
      });
      const chapter: Chapter = {
        id: `${bookSlug}/${chapterSlug}`,
        index,
        title: group.title,
        lessons,
      };
      return group.sourceKey === undefined ? chapter : { ...chapter, sourceKey: group.sourceKey };
    });
  }

  /** Prose words only: lines inside fenced code blocks are not reading time. */
  static countWords(markdown: string): number {
    let inFence = false;
    let words = 0;
    for (const line of markdown.split('\n')) {
      if (FENCE.test(line)) {
        inFence = !inFence;
        continue;
      }
      if (!inFence) words += line.split(/\s+/).filter(Boolean).length;
    }
    return words;
  }

  #groupIntoChapters(sections: readonly Section[]): ChapterGroup[] {
    const groups: ChapterGroup[] = [];
    for (const section of sections) {
      const current = groups.at(-1);
      if (section.depth <= this.#chapterDepth || current === undefined) {
        groups.push({ title: section.heading, sourceKey: section.sourceKey, sections: [section] });
      } else {
        current.sections.push(section);
      }
    }
    return groups;
  }

  /** One candidate per section one level below the chapter; deeper sections fold in. */
  #candidates(sections: readonly Section[]): Draft[] {
    const drafts: Draft[] = [];
    for (const section of sections) {
      const last = drafts.at(-1);
      if (last === undefined || section.depth <= this.#chapterDepth + 1) {
        drafts.push({ title: section.heading, body: section.body });
      } else {
        const marks = '#'.repeat(Math.min(6, section.depth));
        last.body = `${last.body}\n\n${marks} ${section.heading}\n\n${section.body}`;
      }
    }
    return drafts;
  }

  /** Short drafts absorb the next one; an empty intro takes the next draft's title. */
  #merge(drafts: Draft[]): Draft[] {
    const merged: Draft[] = [];
    for (const draft of drafts) {
      const last = merged.at(-1);
      if (last === undefined || this.#words(last) >= this.#minWords) {
        merged.push({ ...draft });
      } else if (this.#words(last) === 0) {
        last.title = draft.title;
        last.body = draft.body;
      } else {
        last.body = `${last.body}\n\n## ${draft.title}\n\n${draft.body}`;
      }
    }
    // A short tail folds back into the lesson before it.
    if (merged.length >= 2) {
      const tail = merged[merged.length - 1] as Draft;
      const beforeTail = merged[merged.length - 2] as Draft;
      if (this.#words(tail) < this.#minWords) {
        beforeTail.body = `${beforeTail.body}\n\n## ${tail.title}\n\n${tail.body}`;
        merged.pop();
      }
    }
    return merged;
  }

  /** Long drafts split at blank lines outside code fences; a single huge block stays whole. */
  #split(drafts: Draft[]): Draft[] {
    return drafts.flatMap((draft) => {
      if (this.#words(draft) <= this.#maxWords) return [draft];
      const parts: string[] = [];
      let current = '';
      for (const block of SegmentationPolicy.#blocks(draft.body)) {
        const candidate = current ? `${current}\n\n${block}` : block;
        if (current && SegmentationPolicy.countWords(candidate) > this.#maxWords) {
          parts.push(current);
          current = block;
        } else {
          current = candidate;
        }
      }
      parts.push(current);
      return parts.map((body, i) => ({
        title: i === 0 ? draft.title : `${draft.title} (part ${i + 1})`,
        body,
      }));
    });
  }

  /** Paragraph-level blocks; a fenced code block is always one block. */
  static #blocks(markdown: string): string[] {
    const blocks: string[] = [];
    let current: string[] = [];
    let inFence = false;
    for (const line of markdown.split('\n')) {
      if (FENCE.test(line)) inFence = !inFence;
      if (!inFence && line.trim() === '') {
        if (current.length) blocks.push(current.join('\n'));
        current = [];
      } else {
        current.push(line);
      }
    }
    if (current.length) blocks.push(current.join('\n'));
    return blocks;
  }

  #words(draft: Draft): number {
    return SegmentationPolicy.countWords(draft.body);
  }
}

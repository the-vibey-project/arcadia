// Loads content/sources/<book>/practice.yaml (arcadia.practice/v1 or v2): hand-written or
// generated practice, reviewed like code. Strict, so a typo in a key fails rather than
// silently dropping a question.
import { readFile } from 'node:fs/promises';
import { parse } from 'yaml';
import { z } from 'zod';
import type { LessonPractice } from '@arcadia/domain';
import { confineToRoot } from '@arcadia/platform';

const Check = {
  prompt: z.string(),
  choices: z.array(z.string()),
  answer: z.number(),
  explain: z.string(),
};
const LessonV1 = {
  reviewed: z.boolean(),
  summary: z.string(),
  checks: z.array(z.strictObject(Check)),
};

// v2 adds flashcards and held-out exam items, each quoting the lesson text it rests on.
const LessonV2 = {
  ...LessonV1,
  cards: z
    .array(z.strictObject({ front: z.string(), back: z.string(), quote: z.string() }))
    .default([]),
  exam: z.array(z.strictObject({ ...Check, quote: z.string() })).default([]),
};

/** A drafted entry before review (the enrich cache holds these). */
export const PracticeDraftSchema = z.strictObject({
  summary: LessonV2.summary,
  checks: LessonV2.checks,
  cards: LessonV2.cards,
  exam: LessonV2.exam,
});

// v1 files keep loading unchanged; a v1 file that uses a v2 key fails like any other typo.
export const PracticeFileSchema = z.discriminatedUnion('contract', [
  z.strictObject({
    contract: z.literal('arcadia.practice/v1'),
    lessons: z.record(z.string().min(1), z.strictObject(LessonV1)),
  }),
  z.strictObject({
    contract: z.literal('arcadia.practice/v2'),
    lessons: z.record(z.string().min(1), z.strictObject(LessonV2)),
  }),
]);

export interface PracticeLoaderInterface {
  /** Keyed by lesson ID; empty when the book has no practice file yet. */
  load(bookSlug: string): Promise<LessonPractice[]>;
}

export class PracticeLoader implements PracticeLoaderInterface {
  constructor(private readonly sourcesRoot: string) {}

  async load(bookSlug: string): Promise<LessonPractice[]> {
    let text: string;
    try {
      text = await readFile(confineToRoot(`${bookSlug}/practice.yaml`, this.sourcesRoot), 'utf8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
      throw error;
    }
    const file = PracticeFileSchema.parse(parse(text));
    return Object.entries(file.lessons).map(([lessonId, p]) => ({
      lessonId,
      cards: [],
      exam: [],
      ...p,
    }));
  }
}

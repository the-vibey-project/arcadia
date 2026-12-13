// One practice entry as the YAML the author edits on the review screen: the same keys as in
// practice.yaml, without the lesson ID (the screen knows it) or `reviewed` (approval is
// its own button). Parsing checks the shape; PracticePolicy checks the content.
import { parse, stringify } from 'yaml';
import type { LessonPractice } from '@arcadia/domain';
import type { PracticeDraft } from '@arcadia/application';
import { PracticeDraftSchema } from './practice-loader';

export function entryToYaml(entry: LessonPractice): string {
  const { summary, checks, cards, exam } = entry;
  return stringify({ summary, checks, cards, exam }, { lineWidth: 100 });
}

/** Throws an Error whose message says what is wrong, for the screen to show. */
export function draftFromYaml(text: string): PracticeDraft {
  let value: unknown;
  try {
    value = parse(text);
  } catch (error) {
    throw new Error(`not valid YAML: ${(error as Error).message}`);
  }
  const parsed = PracticeDraftSchema.safeParse(value);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join('.') || 'entry'}: ${i.message}`);
    throw new Error(issues.join('; '));
  }
  return parsed.data;
}

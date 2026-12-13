// A quiz assignment's shape, as course.yaml holds it (CourseLoader) and, with its id and book,
// as the private bucket does (R2AssignmentKeys). No Node imports, so the Worker can load it.
import { z } from 'zod';
import { MAX_QUESTIONS, MIN_QUESTIONS } from '@arcadia/domain';

const Text = z.string().min(1);

/**
 * Shape, and that each answer points at one of its choices: a hand-edited index past the last
 * choice fails `arcadia check` and reads as "not open" in the bucket. Whether the quotes are in the
 * unit is QuizPolicy's to judge. The check sits on each question, so the quiz object stays
 * extendable (R2AssignmentKeys adds the id and book).
 */
export const Quiz = z.strictObject({
  kind: z.literal('quiz'),
  reviewed: z.boolean(),
  title: Text,
  hours: z.number().positive(),
  scenario: Text.optional(),
  questions: z
    .array(
      z
        .strictObject({
          prompt: Text,
          choices: z.array(Text).min(2).max(5),
          answer: z.number().int().nonnegative(),
          quote: Text,
        })
        .refine((q) => q.answer < q.choices.length, {
          error: 'every answer must point at a choice',
        }),
    )
    .min(MIN_QUESTIONS)
    .max(MAX_QUESTIONS),
});

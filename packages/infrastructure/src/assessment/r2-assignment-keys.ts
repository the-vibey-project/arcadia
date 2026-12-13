// Each reviewed quiz, questions and answers together, in the private R2 bucket
// (`assignments/<id>.json`), written there at deploy by scripts/publish-premium.ts. Only the
// quiz use cases read it, after the entitlement check; the browser gets a signed set of the
// questions, never the answers.
// The file is checked against course.yaml's quiz schema (each answer pointing at a choice
// included), because a learner's score depends on it: a file that does not fit reads as
// "not open", never as a crash.
import { z } from 'zod';
import {
  assignmentKeyPath,
  type AssignmentKey,
  type AssignmentKeysInterface,
} from '@arcadia/application';
import { Quiz } from '../catalog/quiz-schema';
import type { R2KeyBucketLike } from '../content/r2-practice-keys';

const Text = z.string().min(1);

const QuizKey = Quiz.extend({ id: Text, book: Text });

export class R2AssignmentKeys implements AssignmentKeysInterface {
  constructor(private readonly bucket: R2KeyBucketLike) {}

  async open(assignmentId: string): Promise<AssignmentKey | null> {
    const object = await this.bucket.get(assignmentKeyPath(assignmentId));
    if (!object) return null;
    let parsed: unknown;
    try {
      parsed = JSON.parse(await object.text());
    } catch {
      return null;
    }
    const quiz = QuizKey.safeParse(parsed);
    return quiz.success ? quiz.data : null;
  }
}

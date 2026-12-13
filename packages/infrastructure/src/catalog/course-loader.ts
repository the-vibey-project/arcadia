// Loads content/sources/<book>/course.yaml (arcadia.course/v2): a book's quiz assignments and
// the units that set them. Strict like practice.yaml, so a typo fails rather than dropping a
// question. A arcadia.course/v1 file (written, code and project assignments) is refused with a
// message that says to rewrite it.
import { readFile } from 'node:fs/promises';
import { parse } from 'yaml';
import { z } from 'zod';
import type { AssignmentKey, Course } from '@arcadia/application';
import { confineToRoot } from '@arcadia/platform';
import { Quiz } from './quiz-schema';

export { Quiz } from './quiz-schema';

const Text = z.string().min(1);
export const COURSE_CONTRACT = 'arcadia.course/v2';

export const CourseFileSchema = z.strictObject({
  contract: z.literal(COURSE_CONTRACT),
  credits: z.number().int().positive().optional(),
  units: z.array(
    z.strictObject({
      week: z.number().int().positive(),
      title: Text,
      lessons: z.array(Text),
      assignments: z.array(Text),
    }),
  ),
  assignments: z.record(Text, Quiz),
});

export type CourseFile = z.infer<typeof CourseFileSchema>;

/** The parsed file; a v1 file gets its own message rather than the schema's. */
export function parseCourseFile(bookSlug: string, raw: unknown): CourseFile {
  if ((raw as { contract?: unknown } | null)?.contract === 'arcadia.course/v1') {
    throw new Error(
      `${bookSlug}/course.yaml is arcadia.course/v1, which held written, code and project assignments; rewrite it as ${COURSE_CONTRACT}, which holds quizzes only`,
    );
  }
  return CourseFileSchema.parse(raw);
}

/** Every problem a schema cannot see: ids outside the book, units naming what is not there. */
export function courseProblems(book: string, file: CourseFile): string[] {
  const found: string[] = [];
  for (const id of Object.keys(file.assignments)) {
    if (!id.startsWith(`${book}/`)) found.push(`${id} is not an assignment of ${book}`);
  }
  for (const unit of file.units) {
    for (const id of unit.assignments) {
      if (!(id in file.assignments)) {
        found.push(`unit ${String(unit.week)} lists ${id}, which is not defined`);
      }
    }
  }
  return found;
}

export interface CourseLoaderInterface {
  /** The book's course, or null when it has no course.yaml. */
  load(bookSlug: string): Promise<Course | null>;
}

export class CourseLoader implements CourseLoaderInterface {
  constructor(private readonly sourcesRoot: string) {}

  async load(bookSlug: string): Promise<Course | null> {
    let text: string;
    try {
      text = await readFile(confineToRoot(`${bookSlug}/course.yaml`, this.sourcesRoot), 'utf8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw error;
    }
    const file = parseCourseFile(bookSlug, parse(text));
    const found = courseProblems(bookSlug, file);
    if (found.length > 0) throw new Error(`${bookSlug}/course.yaml: ${found.join('; ')}`);
    const assignments: AssignmentKey[] = Object.entries(file.assignments).map(([id, a]) => ({
      ...a,
      id,
      book: bookSlug,
    }));
    return {
      ...(file.credits === undefined ? {} : { credits: file.credits }),
      units: file.units,
      assignments,
    };
  }
}

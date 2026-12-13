// content/sources/<book>/coursework-outline.yaml: the plan `arcadia coursework` drafts first, one
// unit per week with the lessons it covers and the one assignment (a quiz) it asks for. The author may
// edit it before the quizzes are drafted, so it is strict: a typo fails rather than vanishing.
// It is written as v2, whose assignments name no kind; a v1 file, whose assignments named
// written or code, is still read, the kind dropped.
import { Document, parse } from 'yaml';
import { z } from 'zod';
import type { CourseworkOutline } from '@arcadia/domain';
import type { OutlineStoreInterface } from '@arcadia/application';
import { confineToRoot } from '@arcadia/platform';
import { AS_WRITTEN } from './as-written-formatter';
import { writeFileAtomic } from './atomic-write';
import { readIfPresent } from './read-if-present';
import type { TextFormatterInterface } from './interfaces/text-formatter.interface';

const CONTRACT = 'arcadia.coursework-outline/v2';
const HEADER = [
  ' The coursework outline for this book. It comes from `npm run arcadia -- coursework <book>`',
  ' and may be edited before the quizzes are drafted from it.',
].join('\n');

const assignment = {
  id: z.string().min(1),
  title: z.string().min(1),
  brief: z.string().min(1),
};

const fileOf = <A extends z.ZodType>(contract: string, shape: A) =>
  z.strictObject({
    contract: z.literal(contract),
    units: z.array(
      z.strictObject({
        week: z.number().int().positive(),
        title: z.string().min(1),
        lessons: z.array(z.string().min(1)),
        assignment: shape,
      }),
    ),
  });

export const OutlineFileSchema = z.discriminatedUnion('contract', [
  fileOf(CONTRACT, z.strictObject(assignment)),
  fileOf(
    'arcadia.coursework-outline/v1',
    z
      .strictObject({ ...assignment, kind: z.enum(['written', 'code']) })
      .transform(({ id, title, brief }) => ({ id, title, brief })),
  ),
]);

export class YamlOutlineStore implements OutlineStoreInterface {
  constructor(
    private readonly sourcesRoot: string,
    private readonly formatter: TextFormatterInterface = AS_WRITTEN,
  ) {}

  async load(bookSlug: string): Promise<CourseworkOutline | null> {
    const text = await readIfPresent(this.#path(bookSlug));
    if (text === null) return null;
    const { units } = OutlineFileSchema.parse(parse(text));
    return { units };
  }

  async save(bookSlug: string, outline: CourseworkOutline): Promise<void> {
    const path = this.#path(bookSlug);
    const doc = new Document({ contract: CONTRACT, units: outline.units });
    doc.commentBefore = HEADER;
    const text = await this.formatter.format(doc.toString({ lineWidth: 100 }), path);
    OutlineFileSchema.parse(parse(text));
    await writeFileAtomic(path, text);
  }

  #path(bookSlug: string): string {
    return confineToRoot(`${bookSlug}/coursework-outline.yaml`, this.sourcesRoot);
  }
}

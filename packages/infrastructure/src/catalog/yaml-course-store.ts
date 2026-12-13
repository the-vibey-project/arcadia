// content/sources/<book>/course.yaml (arcadia.course/v2) as `arcadia coursework` and its review
// screen change it: drafts arrive with reviewed: false, each listed in the unit that owns it.
// Writes splice only the touched entry's and unit's own text, so the author's comments and every
// other entry stay byte for byte; the result is formatted, checked by what CourseLoader checks
// (the schema and its cross-checks, so a unit never lists an assignment the file lacks) and
// written atomically. A write the loader would refuse leaves the file as it was.
import {
  Document,
  isMap,
  isScalar,
  isSeq,
  parse,
  parseDocument,
  type YAMLMap,
  type YAMLSeq,
} from 'yaml';
import type { Course, CourseStoreInterface } from '@arcadia/application';
import type { CourseworkOutline, OutlineUnit, QuizDraft } from '@arcadia/domain';
import { confineToRoot } from '@arcadia/platform';
import { AS_WRITTEN } from './as-written-formatter';
import { writeFileAtomic } from './atomic-write';
import {
  COURSE_CONTRACT,
  CourseFileSchema,
  CourseLoader,
  courseProblems,
  parseCourseFile,
  type CourseFile,
} from './course-loader';
import { readIfPresent } from './read-if-present';
import type { TextFormatterInterface } from './interfaces/text-formatter.interface';

const WIDTH = 100;
const HEADER = [
  ' Coursework for this book. Drafts come from `npm run arcadia -- coursework <book>` with',
  ' reviewed: false. Only reviewed quizzes are published.',
].join('\n');

/** One quiz as course.yaml stores it, without its id and its `reviewed` flag. */
function entryOf(draft: QuizDraft): Record<string, unknown> {
  return {
    kind: draft.kind,
    title: draft.title,
    hours: draft.hours,
    ...(draft.scenario === undefined ? {} : { scenario: draft.scenario }),
    questions: draft.questions.map(({ prompt, choices, answer, quote }) => ({
      prompt,
      choices,
      answer,
      quote,
    })),
  };
}

/** The entry with `reviewed` placed after `kind`, where hand-written entries have it. */
const storedEntry = (draft: QuizDraft, reviewed: boolean): Record<string, unknown> => {
  const { kind, ...rest } = entryOf(draft);
  return { kind, reviewed, ...rest };
};

/** One quiz as the review screen edits it: course.yaml's shape, minus the id and flag. */
export function courseworkToYaml(draft: QuizDraft): string {
  return new Document(entryOf(draft)).toString({ lineWidth: WIDTH });
}

/** Reads that text back. Throws the schema's message for anything course.yaml would refuse. */
export function courseworkFromYaml(text: string): QuizDraft {
  const id = 'draft/assignment';
  const body: unknown = parse(text);
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw new Error('an assignment is a map of keys and values');
  }
  const file = CourseFileSchema.parse({
    contract: COURSE_CONTRACT,
    units: [],
    assignments: { [id]: { reviewed: false, ...body } },
  });
  // The schema has just parsed exactly this one entry.
  const entry = file.assignments[id] as CourseFile['assignments'][string];
  return {
    kind: entry.kind,
    title: entry.title,
    hours: entry.hours,
    ...(entry.scenario === undefined ? {} : { scenario: entry.scenario }),
    questions: entry.questions,
  };
}

type Range = [number, number, number];
const rangeOf = (node: unknown): Range => (node as { range: Range }).range;
const splice = (text: string, start: number, end: number, insert: string) =>
  `${text.slice(0, start)}${insert}${text.slice(end)}`;
const lineStart = (text: string, at: number) => text.lastIndexOf('\n', at - 1) + 1;
/** How far the line holding `at` is indented: where its `- ` or key begins. */
const indentOf = (text: string, at: number) => {
  const before = text.slice(lineStart(text, at), at);
  return before.length - before.trimStart().length;
};
const indented = (block: string, indent: number) =>
  block
    .split('\n')
    .map((line) => (line === '' ? line : `${' '.repeat(indent)}${line}`))
    .join('\n');
/** Appends or inserts whole lines of text at `at`, ending the line before them first. */
const insertLines = (text: string, at: number, block: string) =>
  splice(text, at, at, text[at - 1] === '\n' ? block : `\n${block}`);

/** A block collection with something in it: the only kind whose text can be spliced. */
const spliceable = <T extends YAMLMap | YAMLSeq>(node: unknown, guard: (n: unknown) => n is T) =>
  guard(node) && node.items.length > 0 && !node.flow ? node : null;

interface Unit {
  week: number;
  title: string;
  lessons: string[];
  assignments: string[];
}

const unitsOf = (doc: Document): Unit[] => (doc.toJS() as { units?: Unit[] }).units ?? [];

/** Replaces a unit's assignments list, leaving the line break a block list ends with. */
const withList = (text: string, list: unknown, ids: string[]) => {
  const [start, end] = rangeOf(list);
  const stop = text.slice(start, end).trimEnd().length + start;
  return splice(text, start, stop, flowList(ids));
};

const flowSeq = (doc: Document, items: string[]) => {
  const seq = doc.createNode(items) as YAMLSeq;
  seq.flow = true;
  return seq;
};

const flowList = (ids: string[]) => {
  const doc = new Document();
  doc.contents = flowSeq(doc, ids);
  return doc.toString({ lineWidth: WIDTH }).trimEnd();
};

/** Units as a sequence, their lesson and assignment lists in flow style like the demo's. */
function unitsNode(doc: Document, units: Unit[]): YAMLSeq {
  const seq = doc.createNode([]) as YAMLSeq;
  for (const unit of units) {
    const node = doc.createNode({ week: unit.week, title: unit.title }) as YAMLMap;
    node.set('lessons', flowSeq(doc, unit.lessons));
    node.set('assignments', flowSeq(doc, unit.assignments));
    seq.add(node);
  }
  return seq;
}

const rewriteUnits = (doc: Document, units: Unit[]) => {
  doc.set('units', unitsNode(doc, units));
  return doc.toString({ lineWidth: WIDTH });
};

/** The unit that owns `id`, in the file, with its assignments list: created, or extended. */
function withUnit(text: string, outline: OutlineUnit, id: string): string {
  const doc = parseDocument(text);
  const units = unitsOf(doc);
  const elsewhere = units.find((u) => u.week !== outline.week && u.assignments.includes(id));
  if (elsewhere) throw new Error(`${id} is already listed under week ${String(elsewhere.week)}`);
  const existing = units.find((u) => u.week === outline.week);
  if (existing?.assignments.includes(id)) return text;
  const block = spliceable(doc.get('units', true), isSeq);
  if (existing) {
    const merged = { ...existing, assignments: [...existing.assignments, id] };
    if (!block)
      return rewriteUnits(
        doc,
        units.map((u) => (u === existing ? merged : u)),
      );
    const list = (block.items[units.indexOf(existing)] as YAMLMap).get('assignments', true);
    return withList(text, list, merged.assignments);
  }
  const created: Unit = {
    week: outline.week,
    title: outline.title,
    lessons: [...outline.lessons],
    assignments: [id],
  };
  const before = units.findIndex((u) => u.week > outline.week);
  if (!block) {
    return rewriteUnits(
      doc,
      before < 0 ? [...units, created] : units.toSpliced(before, 0, created),
    );
  }
  const first = rangeOf(block.items[0])[0];
  const indent = indentOf(text, first);
  const printed = new Document();
  printed.contents = unitsNode(printed, [created]);
  const lines = indented(printed.toString({ lineWidth: WIDTH - indent }), indent);
  const at = before < 0 ? rangeOf(block)[2] : lineStart(text, rangeOf(block.items[before])[0]);
  return insertLines(text, at, lines);
}

/** Takes `id` out of the units that list it, and a unit that is left with nothing. */
function withoutAssigned(text: string, id: string): string {
  const doc = parseDocument(text);
  const units = unitsOf(doc);
  const owner = units.find((u) => u.assignments.includes(id));
  if (!owner) return text;
  const left = owner.assignments.filter((a) => a !== id);
  const block = spliceable(doc.get('units', true), isSeq);
  const only = block?.items.length === 1;
  const next = (() => {
    if (!block || (only && left.length === 0)) {
      return rewriteUnits(
        doc,
        units.flatMap((u) =>
          u !== owner ? [u] : left.length > 0 ? [{ ...u, assignments: left }] : [],
        ),
      );
    }
    const item = block.items[units.indexOf(owner)] as YAMLMap;
    if (left.length > 0) {
      const list = item.get('assignments', true);
      return withList(text, list, left);
    }
    return splice(text, lineStart(text, rangeOf(item)[0]), rangeOf(item)[2], '');
  })();
  return withoutAssigned(next, id);
}

const rewriteEntries = (doc: Document, entries: Record<string, unknown>) => {
  doc.set('assignments', doc.createNode(entries));
  return doc.toString({ lineWidth: WIDTH });
};

const entriesOf = (doc: Document): Record<string, unknown> =>
  (doc.toJS() as { assignments?: Record<string, unknown> }).assignments ?? {};

/** The span of one entry: from the start of its key's line to the end of its value. */
const spanOf = (text: string, entries: YAMLMap, id: string) => {
  const pair = entries.items.find((p) => String((p.key as { value: unknown }).value) === id);
  return pair && { start: lineStart(text, rangeOf(pair.key)[0]), end: rangeOf(pair.value)[2] };
};

/** Replaces the entry `id`, or appends it to `assignments`. */
function withEntry(text: string, id: string, value: unknown): string {
  const doc = parseDocument(text);
  const entries = spliceable(doc.get('assignments', true), isMap);
  if (!entries) return rewriteEntries(doc, { ...entriesOf(doc), [id]: value });
  const first = rangeOf(entries.items[0]?.key)[0];
  const indent = indentOf(text, first);
  const block = indented(
    new Document({ [id]: value }).toString({ lineWidth: WIDTH - indent }),
    indent,
  );
  const span = spanOf(text, entries, id);
  return span
    ? splice(text, span.start, span.end, block)
    : insertLines(text, rangeOf(entries)[2], block);
}

function withoutEntry(text: string, id: string): string {
  const doc = parseDocument(text);
  const entries = spliceable(doc.get('assignments', true), isMap);
  if (!entries || entries.items.length === 1) {
    const kept = Object.entries(entriesOf(doc)).filter(([key]) => key !== id);
    return rewriteEntries(doc, Object.fromEntries(kept));
  }
  // The caller has checked the entry exists, so its span is there.
  const span = spanOf(text, entries, id) as { start: number; end: number };
  return splice(text, span.start, span.end, '');
}

const hasEntry = (text: string | null, id: string) =>
  text !== null && parseDocument(text).hasIn(['assignments', id]);

export class YamlCourseStore implements CourseStoreInterface {
  readonly #queue = new Map<string, Promise<void>>();
  readonly #loader: CourseLoader;

  constructor(
    private readonly sourcesRoot: string,
    private readonly formatter: TextFormatterInterface = AS_WRITTEN,
  ) {
    this.#loader = new CourseLoader(sourcesRoot);
  }

  load(bookSlug: string): Promise<Course | null> {
    return this.#loader.load(bookSlug);
  }

  add(bookSlug: string, outline: CourseworkOutline, id: string, draft: QuizDraft): Promise<void> {
    const unit = outline.units.find((u) => u.assignment.id === id);
    if (!unit) return Promise.reject(new Error(`the outline has no assignment ${id}`));
    const path = this.#path(bookSlug);
    return this.#queued(path, async () => {
      const start = (await readIfPresent(path)) ?? this.#empty();
      const entry = withEntry(start, id, storedEntry(draft, false));
      await this.#write(bookSlug, path, withUnit(entry, unit, id));
    });
  }

  replace(bookSlug: string, id: string, draft: QuizDraft): Promise<void> {
    const path = this.#path(bookSlug);
    return this.#queued(path, async () => {
      const text = await readIfPresent(path);
      if (text === null || !hasEntry(text, id)) throw new Error(`no assignment ${id}`);
      // An edit keeps the entry's review state: approving is its own step.
      const reviewed = parseDocument(text).getIn(['assignments', id, 'reviewed']) === true;
      await this.#write(bookSlug, path, withEntry(text, id, storedEntry(draft, reviewed)));
    });
  }

  drop(bookSlug: string, id: string): Promise<void> {
    const path = this.#path(bookSlug);
    return this.#queued(path, async () => {
      const text = await readIfPresent(path);
      if (text === null || !hasEntry(text, id)) throw new Error(`no assignment ${id}`);
      await this.#write(bookSlug, path, withoutAssigned(withoutEntry(text, id), id));
    });
  }

  setReviewed(bookSlug: string, id: string, reviewed: boolean): Promise<void> {
    const path = this.#path(bookSlug);
    return this.#queued(path, async () => {
      // Splices the flag's own characters only, so nothing needs formatting or re-checking.
      const text = (await readIfPresent(path)) ?? '';
      const node = parseDocument(text).getIn(['assignments', id, 'reviewed'], true);
      if (!isScalar(node) || !node.range) throw new Error(`no assignment ${id}`);
      const [start, end] = node.range;
      await writeFileAtomic(path, splice(text, start, end, String(reviewed)));
    });
  }

  #path(bookSlug: string): string {
    return confineToRoot(`${bookSlug}/course.yaml`, this.sourcesRoot);
  }

  #empty(): string {
    const doc = new Document({ contract: COURSE_CONTRACT, units: [], assignments: {} });
    doc.commentBefore = HEADER;
    return doc.toString();
  }

  /** Formats, then writes only what CourseLoader would accept. */
  async #write(bookSlug: string, path: string, text: string): Promise<void> {
    const next = await this.formatter.format(text, path);
    const found = courseProblems(bookSlug, parseCourseFile(bookSlug, parse(next)));
    if (found.length > 0) throw new Error(`${bookSlug}/course.yaml: ${found.join('; ')}`);
    await writeFileAtomic(path, next);
  }

  #queued(path: string, work: () => Promise<void>): Promise<void> {
    const before = this.#queue.get(path) ?? Promise.resolve();
    const next = before.catch(() => undefined).then(work);
    this.#queue.set(path, next);
    return next;
  }
}

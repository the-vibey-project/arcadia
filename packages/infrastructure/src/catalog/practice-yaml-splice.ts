// Text-level edits to a practice.yaml. Printing the whole yaml Document again re-folds every
// long string to the writer's line width, so one new draft would re-wrap every entry the author had
// already approved. These functions splice only the changed text instead: an entry's own lines
// are replaced, appended at the end of `lessons`, or cut out, and every other byte stays put.
// The caller validates the result against the schema before anything is written.
import { Document, isMap, isScalar, parseDocument, type YAMLMap } from 'yaml';

const WIDTH = 100;

type Range = [number, number, number];
const rangeOf = (node: unknown): Range => (node as { range: Range }).range;

const splice = (text: string, start: number, end: number, insert: string) =>
  `${text.slice(0, start)}${insert}${text.slice(end)}`;

const lineStart = (text: string, at: number) => text.lastIndexOf('\n', at - 1) + 1;

/** Prints the whole document with `lessons` as given: only for a map with nothing to keep. */
const rewrite = (doc: Document, lessons: Record<string, unknown>) => {
  doc.set('lessons', doc.createNode(lessons, { flow: false }));
  return doc.toString({ lineWidth: WIDTH });
};

const lessonsOf = (text: string) => {
  const doc = parseDocument(text);
  const lessons = doc.get('lessons', true);
  return { doc, lessons: isMap(lessons) && lessons.items.length > 0 ? lessons : null };
};

/** Where one lesson's lines run: from the start of its key's line to the end of its value. */
const spanOf = (text: string, lessons: YAMLMap, lessonId: string) => {
  const pair = lessons.items.find((p) => String((p.key as { value: unknown }).value) === lessonId);
  return pair && { start: lineStart(text, rangeOf(pair.key)[0]), end: rangeOf(pair.value)[2] };
};

export function withContract(text: string, contract: string): string {
  const doc = parseDocument(text);
  const node = doc.get('contract', true);
  if (!isScalar(node)) {
    doc.set('contract', contract);
    return doc.toString({ lineWidth: WIDTH });
  }
  const [start, end] = rangeOf(node);
  return splice(text, start, end, contract);
}

export function withLesson(text: string, lessonId: string, value: unknown): string {
  const { doc, lessons } = lessonsOf(text);
  if (!lessons) return rewrite(doc, { [lessonId]: value });
  const firstKey = rangeOf(lessons.items[0]?.key)[0];
  const indent = firstKey - lineStart(text, firstKey);
  const block = new Document({ [lessonId]: value })
    .toString({ lineWidth: WIDTH - indent })
    .split('\n')
    .map((line) => (line === '' ? line : `${' '.repeat(indent)}${line}`))
    .join('\n');
  const span = spanOf(text, lessons, lessonId);
  if (span) return splice(text, span.start, span.end, block);
  const at = rangeOf(lessons)[2];
  return splice(text, at, at, text[at - 1] === '\n' ? block : `\n${block}`);
}

export function withoutLesson(text: string, lessonId: string): string {
  const { doc, lessons } = lessonsOf(text);
  const span = lessons && spanOf(text, lessons, lessonId);
  if (!span) return text;
  if (lessons.items.length === 1) return rewrite(doc, {});
  return splice(text, span.start, span.end, '');
}

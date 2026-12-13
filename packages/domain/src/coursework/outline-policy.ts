// What makes a course outline fit its book: three to five titled weekly units whose lessons are
// the book's lessons, each once and in order, with one assignment a unit that has an id of the
// book's own, a title and a brief. Every assignment is drafted as a quiz, so it names no kind.
import type {
  CourseworkOutline,
  OutlineFacts,
  OutlinePolicyInterface,
} from './interfaces/coursework.interface';

export const MIN_UNITS = 3;
export const MAX_UNITS = 5;

export class OutlinePolicy implements OutlinePolicyInterface {
  problems(outline: CourseworkOutline, facts: OutlineFacts): string[] {
    const found: string[] = [];
    const { units } = outline;
    const count = units.length;
    if (count < MIN_UNITS || count > MAX_UNITS) {
      found.push(`needs ${String(MIN_UNITS)} to ${String(MAX_UNITS)} units`);
    }
    if (units.some((unit, i) => unit.week !== i + 1)) {
      found.push(`weeks must run 1 to ${String(count)}`);
    }

    const known = new Set(facts.lessonIds);
    const seen = new Set<string>();
    const repeated = new Set<string>();
    const listed: string[] = [];
    for (const unit of units) {
      for (const id of unit.lessons) {
        listed.push(id);
        if (seen.has(id) && !repeated.has(id)) {
          repeated.add(id);
          found.push(`${id} is in more than one unit`);
        }
        seen.add(id);
        if (!known.has(id)) found.push(`${id} is not a lesson of ${facts.book}`);
      }
    }
    for (const id of facts.lessonIds) {
      if (!seen.has(id)) found.push(`${id} is in no unit`);
    }
    const sameLessons = listed.length === facts.lessonIds.length && seen.size === known.size;
    if (sameLessons && listed.some((id, i) => id !== facts.lessonIds[i])) {
      found.push('lessons must follow the book in order');
    }

    const used = new Set<string>();
    units.forEach((unit, i) => {
      const at = `unit ${String(i + 1)}`;
      const { assignment } = unit;
      if (!unit.title.trim()) found.push(`${at} needs a title`);
      if (!assignment.id.startsWith(`${facts.book}/`)) {
        found.push(`${assignment.id} is not an assignment of ${facts.book}`);
      }
      if (used.has(assignment.id)) found.push(`${assignment.id} is used twice`);
      used.add(assignment.id);
      if (!assignment.title.trim() || !assignment.brief.trim()) {
        found.push(`${at}: the assignment needs a title and a brief`);
      }
    });
    return found;
  }
}

// Cuts a course from a larger work: promotes the headings of chosen files one level, then
// drops the sections the course leaves out. A dropped section takes every deeper section
// after it, up to the next one at its own level or above.
import type { Section, SourceDocument } from './interfaces/segmentation.interface';
import type { OutlineRules, SourceOutlineInterface } from './interfaces/source-outline.interface';

export class SourceOutline implements SourceOutlineInterface {
  apply(document: SourceDocument, rules: OutlineRules): SourceDocument {
    const promote = new Set(rules.promoteKeys ?? []);
    const promoted = document.sections.map((s) =>
      s.sourceKey !== undefined && promote.has(s.sourceKey)
        ? { ...s, depth: Math.max(1, s.depth - 1) }
        : s,
    );
    const omit = new Set(rules.omit ?? []);
    const unmatched = new Set(omit);
    const kept: Section[] = [];
    let droppingAt: number | undefined;
    for (const section of promoted) {
      if (droppingAt !== undefined && section.depth > droppingAt) continue;
      droppingAt = undefined;
      if (omit.has(section.heading)) {
        unmatched.delete(section.heading);
        droppingAt = section.depth;
        continue;
      }
      kept.push(section);
    }
    if (unmatched.size > 0) {
      throw new RangeError(
        `outline: no section is titled ${[...unmatched].map((h) => `"${h}"`).join(', ')}`,
      );
    }
    return { ...document, sections: kept };
  }
}

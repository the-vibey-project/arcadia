// What makes a lesson's slide deck comprehensive enough to publish: every section of the
// lesson has a slide, a long lesson has slides in proportion, and every slide carries three
// or four short points (a slide is a summary to look at, not the lesson again).
import type { DeckPolicyInterface, DeckSlide } from './interfaces/deck-policy.interface';

export const MIN_POINTS = 3;
export const MAX_POINTS = 4;
export const MAX_POINT_WORDS = 30;
export const MAX_TITLE_CHARACTERS = 80;
/** One slide for about this many words of lesson, at least. */
export const WORDS_PER_SLIDE = 350;

const words = (text: string) => text.split(/\s+/).filter(Boolean).length;
const prose = (markdown: string) => markdown.replace(/^```[\s\S]*?^```\s*$/gm, '');

/** The lesson's sections: '' for an opening with words in it, then each `##` heading. */
export function lessonSections(lessonBody: string): string[] {
  const [opening = '', ...rest] = prose(lessonBody).split(/^## /m);
  const headings = rest.map((section) => (section.split('\n')[0] as string).trim());
  return words(opening) > 0 ? ['', ...headings] : headings;
}

export class DeckPolicy implements DeckPolicyInterface {
  problems(slides: readonly DeckSlide[], lessonBody: string): string[] {
    const found: string[] = [];
    const sections = lessonSections(lessonBody);
    const known = new Set(sections);
    slides.forEach((slide, i) => {
      const at = `slide ${String(i + 1)}`;
      if (!known.has(slide.section)) {
        found.push(`${at}: no section "${slide.section}" in the lesson`);
      }
      if (slide.points.length < MIN_POINTS || slide.points.length > MAX_POINTS) {
        found.push(`${at}: needs ${String(MIN_POINTS)} or ${String(MAX_POINTS)} points`);
      }
      if (!slide.title.trim()) found.push(`${at}: title is empty`);
      if (slide.title.length > MAX_TITLE_CHARACTERS) {
        found.push(`${at}: title is longer than ${String(MAX_TITLE_CHARACTERS)} characters`);
      }
      slide.points.forEach((point, j) => {
        const where = `${at}, point ${String(j + 1)}`;
        if (!point.trim()) found.push(`${where}: empty`);
        else if (words(point) > MAX_POINT_WORDS) {
          found.push(`${where}: more than ${String(MAX_POINT_WORDS)} words`);
        }
      });
    });
    const covered = new Set(slides.map((s) => s.section));
    for (const section of sections) {
      if (section && !covered.has(section)) {
        found.push(`no slide covers the section "${section}"`);
      }
    }
    const needed = Math.max(1, Math.ceil(words(prose(lessonBody)) / WORDS_PER_SLIDE));
    if (slides.length < needed) {
      found.push(
        needed === 1
          ? 'needs at least 1 slide'
          : `a lesson this long needs at least ${String(needed)} slides`,
      );
    }
    return found;
  }
}

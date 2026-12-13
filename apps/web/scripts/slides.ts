// A lesson's slides, built at import time from its Markdown: one slide per `##` section, its
// heading and the opening sentence of up to MAX_SLIDE_POINTS paragraphs.
import type { Slide } from '../lib/catalog-types';
import { inlineMathToText } from './lesson-markdown';

/** Points on one slide: three fit most sections, and some need a fourth. */
export const MAX_SLIDE_POINTS = 4;

const plain = (md: string) =>
  md
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[*_`>]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
/** Words whose period does not end a sentence: titles, Latin shorthand, initials. */
const ABBREVIATION = /(?:^|\s)(?:Dr|Mr|Mrs|Ms|St|Rev|Prof|vs|etc|e\.g|i\.e|cf|al|vol|pp?|[A-Z])\.$/;
/**
 * The paragraph's whole first sentence. A slide point is never cut mid-sentence: the
 * card grows to fit, and a sentence that stops at "…" reads as missing content.
 */
const firstSentence = (paragraph: string) => {
  const text = plain(paragraph);
  const terminator = /[.!?…]["'”’)\]]*(?=\s|$)/g;
  for (let m = terminator.exec(text); m; m = terminator.exec(text)) {
    const candidate = text.slice(0, m.index + m[0].length);
    if (!ABBREVIATION.test(candidate)) return candidate;
  }
  return text;
};

/**
 * A paragraph's text for a slide: a callout's markers and bold lead-in ("**In plain
 * words.**") go, so a paper's plain-words box makes a good point.
 */
const slideText = (paragraph: string) =>
  paragraph.replace(/^\[\/?CALLOUT\]\s*/gm, '').replace(/^\*\*[^*\n]+\.\*\*\s*/, '');

export function slidesFor(title: string, body: string, math = false): Slide[] {
  const sections = body.split(/^## /m);
  const slides: Slide[] = [];
  sections.forEach((section, i) => {
    const [heading, ...rest] = i === 0 ? [title, section] : section.split('\n');
    const paragraphs = (i === 0 ? section : rest.join('\n'))
      .split(/\n{2,}/)
      // Not headings, code, tables, display math, images or their captions.
      .filter((p) => p.trim() && !/^\s*(#|```|\||\$\$|!\[|\*\*(Figure|Table) \d+\.)/.test(p));
    const points = paragraphs
      .slice(0, MAX_SLIDE_POINTS)
      .map((p) => firstSentence(slideText(math ? inlineMathToText(p) : p)))
      .filter(Boolean);
    if (points.length > 0) slides.push({ title: (heading ?? title).trim(), points });
  });
  return slides;
}

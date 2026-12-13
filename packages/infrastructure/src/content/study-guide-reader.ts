// Reads a discussion guide written either way the manuscripts write one:
//
//   ## Session One: What You Are Working With      ## Session One: The Terrain
//   **Chapters 1-5:** Autism, ...                   ### *Chapters One and Two: How ...*
//   **Overview.** ...                               **Session Overview**
//   1. A question ...                               (its paragraph)
//   **This week.** ...                              **Discussion Questions**
//   **Go deeper.** ...                              1. A question ...
//                                                   **This Week**
//                                                   (its paragraph)
//
// A session takes in its subsections. Sections that are not sessions ("How to Use This
// Guide") are skipped.
import { readFile } from 'node:fs/promises';
import type { GuideSessionSource, Section } from '@arcadia/domain';
import type { StudyGuideReaderInterface } from '@arcadia/application';
import { MarkdownSectionParser } from './markdown-sections';

const SESSION = /^session\s+[\w-]+\s*:\s*(.+)$/i;
const CHAPTERS = /^\*\*(chapters?\b[^*]*)\*\*/im;
/** A subheading naming the readings: "*Chapters One and Two: How Manipulation Is Built*". */
const CHAPTERS_HEADING = /^[*_]*(chapters?\b[^:*_]*)/i;
const QUESTION = /^\d+\.\s+(.+)$/gm;
const LABEL = /^\*\*([^*]+)\*\*/;

const OVERVIEW = /^(?:session )?overview$/i;
const THIS_WEEK = /^this week\b/i;
const GO_DEEPER = /^go deeper$/i;

/**
 * The text of a bold label: what follows it on the same line ("**Overview.** Text"), or
 * else the paragraph under it ("**Session Overview**", a blank line, then the text).
 */
const labelled = (body: string, label: RegExp): string => {
  const lines = body.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = (lines[i] as string).trim();
    const match = LABEL.exec(line);
    if (!match || !label.test((match[1] as string).replace(/\.$/, '').trim())) continue;
    const inline = line.slice(match[0].length).trim();
    if (inline) return inline;
    // The paragraph under the label: the following lines, up to the first blank one.
    const rest = lines
      .slice(i + 1)
      .join('\n')
      .trim();
    return rest.replace(/\n\s*\n[\s\S]*$/, '').replace(/\s*\n\s*/g, ' ');
  }
  return '';
};

export class StudyGuideReader implements StudyGuideReaderInterface {
  constructor(private readonly sections = new MarkdownSectionParser()) {}

  async read(path: string): Promise<GuideSessionSource[]> {
    const markdown = await readFile(path, 'utf8');
    const sections = this.sections.parse(markdown);
    return sections.flatMap((section, i) => {
      const title = SESSION.exec(section.heading)?.[1];
      if (title === undefined) return [];
      const subsections = this.#subsections(sections, i);
      const body = [section.body, ...subsections.map((s) => s.body)].join('\n\n');
      const chapters =
        CHAPTERS.exec(body)?.[1] ??
        subsections.map((s) => CHAPTERS_HEADING.exec(s.heading)?.[1]).find(Boolean) ??
        '';
      return [
        {
          title: title.trim(),
          chapters: chapters.replace(/:\s*$/, '').trim(),
          overview: labelled(body, OVERVIEW),
          questions: [...body.matchAll(QUESTION)].map((m) => (m[1] as string).trim()),
          thisWeek: labelled(body, THIS_WEEK),
          goDeeper: labelled(body, GO_DEEPER),
        },
      ];
    });
  }

  /** The sections nested under sections[at]: everything deeper, up to the next peer. */
  #subsections(sections: readonly Section[], at: number): Section[] {
    const depth = (sections[at] as Section).depth;
    const end = sections.findIndex((s, j) => j > at && s.depth <= depth);
    return sections.slice(at + 1, end === -1 ? sections.length : end);
  }
}

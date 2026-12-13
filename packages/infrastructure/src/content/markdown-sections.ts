// ATX headings only (`# Title`): the manuscripts use them, and pandoc is asked for them.
// A `#` inside a fenced code block is a comment, not a heading, so fences are tracked.
import type { Section } from '@arcadia/domain';
import type { MarkdownSectionParserInterface } from './interfaces/markdown-sections.interface';

const HEADING = /^(#{1,6})[ \t]+(.*)$/;
const FENCE = /^\s*(```|~~~)/;
const FRONT_MATTER = /^---\r?\n[\s\S]*?\r?\n---\r?\n/;

export class MarkdownSectionParser implements MarkdownSectionParserInterface {
  parse(markdown: string, sourceKey?: string, untitled = 'Untitled'): Section[] {
    const key = sourceKey === undefined ? {} : { sourceKey };
    const sections: Section[] = [];
    let heading: { depth: number; text: string } = { depth: 1, text: untitled };
    let body: string[] = [];
    let inFence = false;
    let preamble = true;

    const flush = () => {
      const text = body.join('\n').trim();
      // Text before the first heading becomes its own section only if there is any.
      if (!preamble || text) {
        sections.push({ depth: heading.depth, heading: heading.text, body: text, ...key });
      }
    };

    for (const line of markdown.replace(FRONT_MATTER, '').split(/\r?\n/)) {
      if (FENCE.test(line)) inFence = !inFence;
      const match = inFence ? null : HEADING.exec(line);
      if (match) {
        flush();
        preamble = false;
        heading = {
          depth: (match[1] as string).length,
          text: MarkdownSectionParser.#text(match[2] as string),
        };
        body = [];
      } else {
        body.push(line);
      }
    }
    flush();
    return sections;
  }

  /** Drops an optional closing run of `#` (`## Title ##`), but keeps `C#`. */
  static #text(raw: string): string {
    const text = raw.trim();
    const open = text.replace(/#+$/, '');
    return open === '' || /[ \t]$/.test(open) ? open.trim() : text;
  }
}

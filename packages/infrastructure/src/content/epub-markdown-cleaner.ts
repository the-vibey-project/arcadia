// An EPUB typeset from LaTeX (tex4ht) comes out of pandoc with its markup still in the
// Markdown: `<span>` anchors inside every heading, a `Chapter One` label glued to the title,
// `<div>` wrappers, comments, a title page, a contents list and an about-the-author page.
// This strips all of that and, when the book labels its chapters, keeps only the chapters:
// everything before the first one (title page, copyright, contents) and from the closing
// `About the Author` page on is dropped, and headings move up a level so each chapter is a
// top-level heading, as in the folder manuscripts. An EPUB with no chapter labels keeps all
// its text and only loses the markup.
import type { EpubMarkdownCleanerInterface } from './interfaces/markdown-sections.interface';

const HEADING = /^(#{1,6})[ \t]/;
/** The `Chapter One` label tex4ht puts in front of a chapter title. */
const CHAPTER_LABEL = /<span class="titlemark">[^<]*<\/span>/;
const CLOSING_PAGE = /^#{1,6}[ \t]+(About the Author|Also by\b)/i;

export class EpubMarkdownCleaner implements EpubMarkdownCleanerInterface {
  clean(markdown: string): string {
    const lines = markdown.split(/\r?\n/);
    const first = lines.findIndex((l) => HEADING.test(l) && CHAPTER_LABEL.test(l));
    if (first === -1) return EpubMarkdownCleaner.#strip(lines).join('\n');
    const end = lines.findIndex(
      (l, i) => i > first && CLOSING_PAGE.test(l.replace(/<\/?span\b[^>]*>/g, '')),
    );
    const chapters = lines.slice(first, end === -1 ? lines.length : end);
    return EpubMarkdownCleaner.#strip(chapters.map(EpubMarkdownCleaner.#promote)).join('\n');
  }

  static #promote(line: string): string {
    const match = HEADING.exec(line);
    return match !== null && (match[1] as string).length > 1 ? line.slice(1) : line;
  }

  static #strip(lines: string[]): string[] {
    return lines
      .map((l) =>
        l
          .replace(CHAPTER_LABEL, '')
          .replace(/<\/?span\b[^>]*>/g, '')
          .replace(/<!--.*?-->/g, '')
          .replace(/^\s*<\/?div\b[^>]*>\s*$/, ''),
      )
      .map((l) => (HEADING.test(l) ? l.replace(/\s+$/, '') : l));
  }
}

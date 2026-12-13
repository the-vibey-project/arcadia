// Reads a staged manuscript: one Markdown file, or a folder of them read in natural order
// ("2_" before "10_"). A leading number in a file name ("01_Autism Chap 1.md") becomes the
// sections' `sourceKey`, which is how audiobook tracks find their chapters later.
import { readFile, readdir, stat } from 'node:fs/promises';
import { basename, extname, join } from 'node:path';
import type { Section, SourceDocument } from '@arcadia/domain';
import type { SourceReaderInterface } from '@arcadia/application';
import { MarkdownSectionParser } from './markdown-sections';
import type { MarkdownSectionParserInterface } from './interfaces/markdown-sections.interface';

export const MARKDOWN_FILE = /\.(md|markdown|mdx)$/i;
const SOURCE_KEY = /^(\d+)[ _.-]/;
export const naturalOrder = (a: string, b: string) =>
  a.localeCompare(b, 'en', { numeric: true, sensitivity: 'base' });

export class MarkdownReader implements SourceReaderInterface {
  constructor(
    private readonly parser: MarkdownSectionParserInterface = new MarkdownSectionParser(),
  ) {}

  async read(sourcePath: string, bookSlug: string): Promise<SourceDocument> {
    const files = (await stat(sourcePath)).isDirectory()
      ? (await readdir(sourcePath))
          .filter((name) => MARKDOWN_FILE.test(name))
          .sort(naturalOrder)
          .map((name) => join(sourcePath, name))
      : [sourcePath];

    const sections: Section[] = [];
    for (const file of files) {
      const name = basename(file);
      const markdown = await readFile(file, 'utf8');
      const title = basename(name, extname(name)).replace(SOURCE_KEY, '');
      sections.push(...this.parser.parse(markdown, SOURCE_KEY.exec(name)?.[1], title));
    }
    return { bookSlug, sections };
  }
}

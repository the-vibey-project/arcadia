import { readdir, stat } from 'node:fs/promises';
import { extname, join } from 'node:path';
import type { SourceDocument } from '@arcadia/domain';
import type { SourceReaderInterface } from '@arcadia/application';
import { MARKDOWN_FILE } from './markdown-reader';
import { PANDOC_FILE } from './pandoc-reader';

/**
 * Picks a reader by what the staged source is: a folder of Markdown, a Markdown file, or a
 * pandoc format. A staged folder holding one DOCX or EPUB and no Markdown is that file.
 */
export class SourceReaderRouter implements SourceReaderInterface {
  constructor(
    private readonly markdown: SourceReaderInterface,
    private readonly pandoc: SourceReaderInterface,
  ) {}

  async read(sourcePath: string, bookSlug: string): Promise<SourceDocument> {
    if ((await stat(sourcePath)).isDirectory()) {
      const names = await readdir(sourcePath);
      const office = names.filter((n) => PANDOC_FILE.test(n));
      if (!names.some((n) => MARKDOWN_FILE.test(n)) && office.length === 1) {
        return this.pandoc.read(join(sourcePath, office[0] as string), bookSlug);
      }
      return this.markdown.read(sourcePath, bookSlug);
    }
    if (MARKDOWN_FILE.test(sourcePath)) return this.markdown.read(sourcePath, bookSlug);
    if (PANDOC_FILE.test(sourcePath)) return this.pandoc.read(sourcePath, bookSlug);
    throw new RangeError(
      `${extname(sourcePath) || sourcePath}: no reader yet (PDF and Fountain readers are still to come)`,
    );
  }
}

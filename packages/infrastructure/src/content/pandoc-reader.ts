// DOCX, EPUB, LaTeX, ODT and HTML go through pandoc to GitHub-flavoured Markdown, then the
// same section parser as a Markdown manuscript. LaTeX is preferred over PDF wherever both
// exist, because a PDF has lost its heading structure.
import { extname } from 'node:path';
import type { SourceDocument } from '@arcadia/domain';
import type { SourceReaderInterface } from '@arcadia/application';
import { EpubMarkdownCleaner } from './epub-markdown-cleaner';
import { MarkdownSectionParser } from './markdown-sections';
import type {
  EpubMarkdownCleanerInterface,
  MarkdownSectionParserInterface,
} from './interfaces/markdown-sections.interface';
import type { CommandRunnerInterface } from '../system/interfaces/command-runner.interface';

export const PANDOC_FILE = /\.(docx|epub|tex|latex|odt|html?|rst)$/i;

export class PandocReader implements SourceReaderInterface {
  constructor(
    private readonly runner: CommandRunnerInterface,
    private readonly parser: MarkdownSectionParserInterface = new MarkdownSectionParser(),
    private readonly binary = 'pandoc',
    private readonly epub: EpubMarkdownCleanerInterface = new EpubMarkdownCleaner(),
  ) {}

  async read(sourcePath: string, bookSlug: string): Promise<SourceDocument> {
    const markdown = await this.runner.run(this.binary, [
      sourcePath,
      '--to=gfm',
      '--wrap=none',
      '--markdown-headings=atx',
    ]);
    const extension = extname(sourcePath);
    const text = extension.toLowerCase() === '.epub' ? this.epub.clean(markdown) : markdown;
    return { bookSlug, sections: this.parser.parse(text, undefined, extension) };
  }
}

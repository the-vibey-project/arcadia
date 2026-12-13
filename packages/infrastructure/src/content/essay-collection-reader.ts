// Reads a staged folder of standalone essays (the portfolio's Faith & Technology essays):
// each file is front matter, then the essay in Markdown with no `# Title` of its own.
//
//   ---
//   title: "AI and the Image of God"
//   tags: ["ai", "theology"]
//   ---
//   As AI systems become ...
//
// The title and tags come from the front matter; a file without a title is named after
// itself. Arranging the essays into themed chapters is the domain's job.
import { readFile, readdir } from 'node:fs/promises';
import { basename, extname, join } from 'node:path';
import { parse } from 'yaml';
import { z } from 'zod';
import type { CollectionEntry, SourceDocument, ThemedCollectionInterface } from '@arcadia/domain';
import type { SourceReaderInterface } from '@arcadia/application';
import { MARKDOWN_FILE, naturalOrder } from './markdown-reader';

const FRONT_MATTER = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/;
// Other front matter (description, publishedDate, image) is accepted and ignored.
const FrontMatter = z.object({
  title: z.string().min(1).optional(),
  tags: z.array(z.string()).optional(),
});

export class EssayCollectionReader implements SourceReaderInterface {
  constructor(private readonly collection: ThemedCollectionInterface) {}

  async read(sourcePath: string, bookSlug: string): Promise<SourceDocument> {
    const names = (await readdir(sourcePath))
      .filter((n) => MARKDOWN_FILE.test(n))
      .sort(naturalOrder);
    const entries: CollectionEntry[] = [];
    for (const name of names) {
      entries.push(
        EssayCollectionReader.#entry(name, await readFile(join(sourcePath, name), 'utf8')),
      );
    }
    return { bookSlug, sections: this.collection.arrange(entries) };
  }

  static #entry(name: string, markdown: string): CollectionEntry {
    const match = FRONT_MATTER.exec(markdown);
    const meta = FrontMatter.parse(match ? (parse(match[1] as string) ?? {}) : {});
    return {
      title: meta.title ?? basename(name, extname(name)),
      tags: meta.tags ?? [],
      body: match ? markdown.slice(match[0].length) : markdown,
    };
  }
}

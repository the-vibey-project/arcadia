import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { CollectionEntry, Section, ThemedCollectionInterface } from '@arcadia/domain';
import { EssayCollectionReader } from '../src/content/essay-collection-reader';
import { tempDir } from './helpers';

/** Records what the reader hands the domain, and answers with a fixed arrangement. */
class RecordingCollection implements ThemedCollectionInterface {
  entries: readonly CollectionEntry[] = [];
  arrange(entries: readonly CollectionEntry[]): Section[] {
    this.entries = entries;
    return [{ depth: 1, heading: 'Theme', body: '' }];
  }
}

describe('EssayCollectionReader', () => {
  it('reads titles and tags from front matter and hands the essays over in name order', async () => {
    const dir = await tempDir();
    await writeFile(
      join(dir, 'b-essay.md'),
      '---\ntitle: "AI and the Image of God"\ntags: ["ai", "theology"]\npublishedDate: "2025-10-29"\n---\n\nAs AI systems become...\n\n## What Is It?\n\nText.\n',
    );
    await writeFile(join(dir, 'a-untitled.md'), '---\ndescription: none\n---\nNo title here.\n');
    await writeFile(join(dir, 'c-empty-front.md'), '---\n\n---\nEmpty front matter.\n');
    await writeFile(join(dir, 'd-plain.md'), 'Just Markdown.\n');
    await writeFile(join(dir, 'notes.txt'), 'Not an essay.');

    const collection = new RecordingCollection();
    const document = await new EssayCollectionReader(collection).read(dir, 'essays');

    expect(document).toEqual({
      bookSlug: 'essays',
      sections: [{ depth: 1, heading: 'Theme', body: '' }],
    });
    expect(collection.entries).toEqual([
      { title: 'a-untitled', tags: [], body: 'No title here.\n' },
      {
        title: 'AI and the Image of God',
        tags: ['ai', 'theology'],
        body: '\nAs AI systems become...\n\n## What Is It?\n\nText.\n',
      },
      { title: 'c-empty-front', tags: [], body: 'Empty front matter.\n' },
      { title: 'd-plain', tags: [], body: 'Just Markdown.\n' },
    ]);
  });

  it('refuses front matter whose tags are not a list', async () => {
    const dir = await tempDir();
    await writeFile(join(dir, 'bad.md'), '---\ntags: theology\n---\nText.\n');
    await expect(
      new EssayCollectionReader(new RecordingCollection()).read(dir, 'b'),
    ).rejects.toThrow();
  });
});

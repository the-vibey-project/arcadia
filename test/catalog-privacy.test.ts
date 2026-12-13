// CI gate for the privacy guard: every folder in the committed catalog must pass the
// deny-list. Adding a personal, legal, medical, financial or client folder fails here.
import { describe, expect, it } from 'vitest';
import { fileURLToPath } from 'node:url';
import { SourceCatalogPolicy } from '@arcadia/domain';
import { CatalogLoader } from '@arcadia/infrastructure';

const sources = fileURLToPath(new URL('../content/sources', import.meta.url));

describe('content/sources/catalog.yaml', () => {
  it('lists only folders the privacy guard allows', async () => {
    const { books } = await new CatalogLoader(sources).catalog();
    const folders = Object.values(books).flatMap((b) =>
      b.audio ? [b.manuscript, b.audio] : [b.manuscript],
    );
    expect(folders.length).toBeGreaterThan(0);
    expect(new SourceCatalogPolicy().violations(folders.map((f) => `${f.root}/${f.path}`))).toEqual(
      [],
    );
  });

  it('has a valid book.yaml for every book', async () => {
    const loader = new CatalogLoader(sources);
    for (const slug of Object.keys((await loader.catalog()).books)) {
      await expect(loader.book(slug)).resolves.toHaveProperty('title');
    }
  });
});

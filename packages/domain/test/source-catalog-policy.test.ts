import { describe, expect, it } from 'vitest';
import { SourceCatalogPolicy } from '../src/catalog/source-catalog-policy';

const policy = new SourceCatalogPolicy();

describe('SourceCatalogPolicy', () => {
  it('allows book manuscripts, audio and code repositories', () => {
    expect(
      policy.violations([
        '/drive/Books/manuscripts/sample-book',
        '/drive/Books/manuscripts/sample-book/36_workbook.md',
        '/drive/Books/manuscripts/a-return-to-what-worked',
        '/drive/Books/audiobook/sample-book/chapters/02-01-chapter-1.mp3',
        '/git/vibey/docs/presumed-defaults.md',
      ]),
    ).toEqual([]);
  });

  it.each([
    ['/drive/Taxes/2025/return.pdf', '"Taxes" is a private folder'],
    ['/drive/Work Files/notes.md', '"Work Files" is a private folder'],
    ['/drive/personal/journal.md', '"personal" is a private folder'],
    ['/drive/Clients/acme/brief.docx', '"Clients" is a private folder'],
    ['/drive/Books/my-book/Resume 2026.pdf', 'looks like a résumé'],
    ['/drive/Books/my-book/my_résumé.docx', 'looks like a résumé'],
    ['/drive/Books/../Medical', 'climbs out of its folder with ".."'],
  ])('refuses %s', (path, reason) => {
    expect(policy.violations([path])).toEqual([{ path, reason }]);
  });

  it('throws with every refused path listed', () => {
    expect(() => {
      policy.assertAllowed(['/a/Court/x', '/a/Photos/y', '/a/ok']);
    }).toThrow(/\/a\/Court\/x: "Court" is a private folder\n {2}\/a\/Photos\/y/);
    expect(() => {
      policy.assertAllowed(['/a/ok']);
    }).not.toThrow();
  });

  it("adds the site's own private folders to the built-in list", () => {
    const strict = new SourceCatalogPolicy(['Drafts', 'Old.Stuff']);
    expect(strict.violations(['/drive/Drafts/book.md', '/drive/Old.Stuff/x.md'])).toEqual([
      { path: '/drive/Drafts/book.md', reason: '"Drafts" is a private folder' },
      { path: '/drive/Old.Stuff/x.md', reason: '"Old.Stuff" is a private folder' },
    ]);
    expect(strict.violations(['/drive/Taxes/a.md'])).toHaveLength(1);
    expect(policy.violations(['/drive/Drafts/book.md', '/drive/OldXStuff/x.md'])).toEqual([]);
  });
});

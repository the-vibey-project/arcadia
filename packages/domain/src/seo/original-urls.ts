// Where a lesson was published first, for its canonical URL: an essay on the portfolio, or a docs
// page on GitHub (spec decisions 1 and 5). Pure: the content build passes the file names.
import type { OriginalUrlsInterface } from './interfaces/search-text.interface';

export class OriginalUrls implements OriginalUrlsInterface {
  /** `<base><file without .md>`: the portfolio serves each essay at its file name. */
  essay(base: string, fileName: string): string {
    return `${base}${fileName.replace(/\.md$/, '')}`;
  }

  /**
   * `<base><file>`, the file being the catalog.yaml `files` entry a chapter came from. Its
   * `sourceKey` is the staged file's 1-based number (`02` is the second file). `where` names the
   * chapter in the error when the key is missing or past the list.
   */
  doc(
    base: string,
    files: readonly string[],
    sourceKey: string | undefined,
    where: string,
  ): string {
    const file = sourceKey === undefined ? undefined : files[Number(sourceKey) - 1];
    if (file === undefined) {
      throw new Error(`${where}: no catalog file for source key ${sourceKey ?? '(none)'}`);
    }
    return `${base}${file}`;
  }
}

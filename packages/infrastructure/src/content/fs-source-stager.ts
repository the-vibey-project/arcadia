// Copies allow-listed manuscript files into content/sources/<book>/manuscript/. The folder
// is replaced whole, so a file removed or excluded upstream disappears from the repo too.
import { copyFile, mkdir, readdir, rm } from 'node:fs/promises';
import type { SourceStagerInterface, StagedFile } from '@arcadia/application';
import { confineToRoot } from '@arcadia/platform';
import { GlobMatcher } from './glob-matcher';
import { naturalOrder } from './markdown-reader';
import type { GlobMatcherInterface } from './interfaces/markdown-sections.interface';

export class FsSourceStager implements SourceStagerInterface {
  constructor(
    private readonly sourcesRoot: string,
    private readonly glob: GlobMatcherInterface = new GlobMatcher(),
  ) {}

  async list(
    dir: string,
    include: readonly string[],
    exclude: readonly string[],
  ): Promise<string[]> {
    const entries = await readdir(dir, { withFileTypes: true });
    return entries
      .filter((e) => e.isFile())
      .map((e) => e.name)
      .filter((name) => include.some((p) => this.glob.matches(name, p)))
      .filter((name) => !exclude.some((p) => this.glob.matches(name, p)))
      .sort(naturalOrder);
  }

  async copy(dir: string, files: readonly StagedFile[], bookSlug: string): Promise<void> {
    const target = confineToRoot(`${bookSlug}/manuscript`, this.sourcesRoot);
    await rm(target, { recursive: true, force: true });
    await mkdir(target, { recursive: true });
    for (const file of files) {
      await copyFile(confineToRoot(file.from, dir), confineToRoot(file.to, target));
    }
  }
}

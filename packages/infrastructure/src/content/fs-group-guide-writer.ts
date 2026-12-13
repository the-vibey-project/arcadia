// Writes content/generated/<book>/group.json beside the manifest, for review in the import PR.
import { mkdir, writeFile } from 'node:fs/promises';
import type { GroupGuide, GroupGuideWriterInterface } from '@arcadia/application';
import { confineToRoot } from '@arcadia/platform';
import { keepDateIfUnchanged } from './kept-date';

export class FsGroupGuideWriter implements GroupGuideWriterInterface {
  constructor(private readonly outRoot: string) {}

  async write(guide: GroupGuide): Promise<void> {
    const dir = confineToRoot(guide.bookSlug, this.outRoot);
    await mkdir(dir, { recursive: true });
    const path = confineToRoot('group.json', dir);
    const dated = await keepDateIfUnchanged(path, guide);
    await writeFile(path, `${JSON.stringify(dated, null, 2)}\n`);
  }
}

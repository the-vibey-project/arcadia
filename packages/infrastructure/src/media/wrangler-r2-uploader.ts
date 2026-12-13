// Uploads media with `wrangler r2 object put`, under whoever is logged in to wrangler on
// this machine: no storage keys in the repo or the environment. `local` writes into the
// state folder `wrangler dev` reads, so local development streams the same objects.
import type { MediaUploaderInterface } from '@arcadia/application';
import type { CommandRunnerInterface } from '../system/interfaces/command-runner.interface';

export type UploadTarget =
  | { readonly kind: 'local'; readonly bucket: string; readonly persistTo: string }
  | { readonly kind: 'remote'; readonly bucket: string };

export class WranglerR2Uploader implements MediaUploaderInterface {
  constructor(
    private readonly runner: CommandRunnerInterface,
    private readonly target: UploadTarget,
    private readonly wrangler = 'wrangler',
  ) {}

  async put(key: string, path: string): Promise<void> {
    const where =
      this.target.kind === 'local'
        ? ['--local', '--persist-to', this.target.persistTo]
        : ['--remote'];
    await this.runner.run(this.wrangler, [
      'r2',
      'object',
      'put',
      `${this.target.bucket}/${key}`,
      '--file',
      path,
      '--content-type',
      'audio/mp4',
      ...where,
    ]);
  }
}

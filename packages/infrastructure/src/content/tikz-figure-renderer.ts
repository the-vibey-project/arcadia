// Draws a paper's figures with the TeX its own build uses: lualatex turns each figure's
// standalone document into a PDF, and pdftocairo turns that into an SVG whose text is
// outlines, so a browser needs none of the paper's fonts. The SVGs sit beside the lessons
// (content/generated/<book>/figures/) and are reviewed and committed with them.
//
// figures/index.json keeps the hash of the TeX each drawing came from. A figure whose TeX
// is unchanged is not drawn again, so the import in CI, which has no TeX installed, passes
// as long as nobody changed a figure; a changed one fails there with a message saying what
// to install, and is drawn by running the import locally.
import { createHash } from 'node:crypto';
import { access, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { LatexFigure } from '@arcadia/domain';
import type { FigureRendererInterface, FigureRenderResult } from '@arcadia/application';
import { confineToRoot } from '@arcadia/platform';
import type { CommandRunnerInterface } from '../system/interfaces/command-runner.interface';

const sha256 = (text: string) => createHash('sha256').update(text).digest('hex');

export class TikzFigureRenderer implements FigureRendererInterface {
  /**
   * @param outRoot usually `content/generated`; nothing is written outside it.
   * @param scratch where each drawing's TeX run happens, removed afterwards.
   */
  constructor(
    private readonly runner: CommandRunnerInterface,
    private readonly outRoot: string,
    private readonly scratch: string = tmpdir(),
  ) {}

  async render(bookSlug: string, figures: readonly LatexFigure[]): Promise<FigureRenderResult> {
    const dir = confineToRoot(`${bookSlug}/figures`, this.outRoot);
    await mkdir(dir, { recursive: true });
    const indexFile = join(dir, 'index.json');
    const previous = await TikzFigureRenderer.#index(indexFile);
    const hashes = new Map<string, string>();
    let drawn = 0;
    for (const figure of figures) {
      const hash = sha256(figure.document);
      const file = confineToRoot(`${figure.key}.svg`, dir);
      hashes.set(figure.key, hash);
      if (previous.get(figure.key) === hash && (await TikzFigureRenderer.#exists(file))) continue;
      await this.#draw(figure, file);
      drawn += 1;
    }
    // A figure the book no longer shows must not linger as a stale file.
    for (const name of await readdir(dir)) {
      if (name.endsWith('.svg') && !hashes.has(name.slice(0, -'.svg'.length))) {
        await rm(join(dir, name));
      }
    }
    const index = Object.fromEntries([...hashes].sort(([a], [b]) => a.localeCompare(b)));
    await writeFile(indexFile, `${JSON.stringify(index, null, 2)}\n`);
    return { drawn, reused: figures.length - drawn };
  }

  async #draw(figure: LatexFigure, file: string): Promise<void> {
    const work = await mkdtemp(join(this.scratch, 'figure-'));
    try {
      const tex = join(work, 'figure.tex');
      await writeFile(tex, figure.document);
      try {
        await this.runner.run('lualatex', [
          '-interaction=nonstopmode',
          '-halt-on-error',
          '-no-shell-escape',
          `-output-directory=${work}`,
          tex,
        ]);
        await this.runner.run('pdftocairo', ['-svg', join(work, 'figure.pdf'), file]);
      } catch (cause) {
        // TeX's own error lines say what broke; the log goes with the scratch folder.
        const log = await readFile(join(work, 'figure.log'), 'utf8').catch(() => '');
        const errors = log
          .split('\n')
          .filter((line) => line.startsWith('!'))
          .slice(0, 3);
        throw new Error(
          `figure ${String(figure.number)} (${figure.key}) did not draw` +
            (errors.length > 0 ? `: ${errors.join(' / ')}` : '') +
            '. Drawing a new or changed figure needs lualatex (TeX Live) and pdftocairo' +
            ' (Poppler) on the PATH.',
          { cause },
        );
      }
    } finally {
      await rm(work, { recursive: true, force: true });
    }
  }

  static async #index(file: string): Promise<Map<string, string>> {
    const text = await readFile(file, 'utf8').catch(() => '{}');
    return new Map(Object.entries(JSON.parse(text) as Record<string, string>));
  }

  static async #exists(file: string): Promise<boolean> {
    return access(file).then(
      () => true,
      () => false,
    );
  }
}

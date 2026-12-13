import { readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { LatexFigure } from '@arcadia/domain';
import { TikzFigureRenderer } from '../src/content/tikz-figure-renderer';
import type { CommandRunnerInterface } from '../src/system/interfaces/command-runner.interface';
import { tempDir } from './helpers';

/** Plays lualatex and pdftocairo: the PDF carries the TeX, the SVG carries the PDF. */
class FakeTex implements CommandRunnerInterface {
  calls: string[] = [];
  constructor(private readonly fail?: { log?: string }) {}
  async run(command: string, args: readonly string[]): Promise<string> {
    this.calls.push(command);
    if (command === 'lualatex') {
      const out = (args.find((a) => a.startsWith('-output-directory=')) as string).split(
        '=',
      )[1] as string;
      if (this.fail) {
        if (this.fail.log !== undefined) await writeFile(join(out, 'figure.log'), this.fail.log);
        throw new Error('lualatex exited 1');
      }
      const tex = await readFile(args.at(-1) as string, 'utf8');
      await writeFile(join(out, 'figure.pdf'), `pdf of ${tex}`);
    } else {
      await writeFile(args[2] as string, `<svg>${await readFile(args[1] as string, 'utf8')}</svg>`);
    }
    return '';
  }
}

const figure = (key: string, document = `tex ${key}`, number = 1): LatexFigure => ({
  key,
  number,
  src: `../../figures/${key}.svg`,
  document,
});

describe('TikzFigureRenderer', () => {
  it('draws each figure once and keeps the drawing while its TeX is unchanged', async () => {
    const root = await tempDir();
    const scratch = await tempDir();
    const tex = new FakeTex();
    const renderer = new TikzFigureRenderer(tex, root, scratch);

    const first = await renderer.render('paper', [figure('b'), figure('a')]);
    expect(first).toEqual({ drawn: 2, reused: 0 });
    const dir = join(root, 'paper/figures');
    expect(await readFile(join(dir, 'a.svg'), 'utf8')).toBe('<svg>pdf of tex a</svg>');
    // Sorted, so a re-import that changes nothing changes no file.
    const index = JSON.parse(await readFile(join(dir, 'index.json'), 'utf8')) as object;
    expect(Object.keys(index)).toEqual(['a', 'b']);
    expect(await readdir(scratch)).toEqual([]);

    tex.calls = [];
    expect(await renderer.render('paper', [figure('b'), figure('a')])).toEqual({
      drawn: 0,
      reused: 2,
    });
    expect(tex.calls).toEqual([]);
  });

  it('redraws a changed or missing drawing and drops one the book no longer shows', async () => {
    const root = await tempDir();
    const renderer = new TikzFigureRenderer(new FakeTex(), root);
    await renderer.render('paper', [figure('a'), figure('b'), figure('gone')]);
    const dir = join(root, 'paper/figures');
    await rm(join(dir, 'b.svg'));

    const result = await renderer.render('paper', [figure('a', 'tex a, edited'), figure('b')]);
    expect(result).toEqual({ drawn: 2, reused: 0 });
    expect((await readdir(dir)).sort()).toEqual(['a.svg', 'b.svg', 'index.json']);
    expect(await readFile(join(dir, 'a.svg'), 'utf8')).toBe('<svg>pdf of tex a, edited</svg>');
  });

  it("names the figure and TeX's own errors when a drawing fails", async () => {
    const root = await tempDir();
    const scratch = await tempDir();
    const log = 'This is LuaTeX\n! Undefined control sequence.\nl.4 \\nope\n! Emergency stop.\n';
    const renderer = new TikzFigureRenderer(new FakeTex({ log }), root, scratch);
    await expect(renderer.render('paper', [figure('ledger', 'x', 3)])).rejects.toThrow(
      'figure 3 (ledger) did not draw: ! Undefined control sequence. / ! Emergency stop.' +
        '. Drawing a new or changed figure needs lualatex (TeX Live) and pdftocairo (Poppler)' +
        ' on the PATH.',
    );
    expect(await readdir(scratch)).toEqual([]);
  });

  it('says what to install when TeX is not there at all', async () => {
    const renderer = new TikzFigureRenderer(new FakeTex({}), await tempDir(), await tempDir());
    await expect(renderer.render('paper', [figure('a')])).rejects.toThrow(
      'figure 1 (a) did not draw. Drawing a new or changed figure needs lualatex',
    );
  });
});

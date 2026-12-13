// arcadia enrich and arcadia review end to end, with a fake model and the real file adapters.
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { DeckDraft, DraftOutcome, EnricherInterface, LessonText } from '@arcadia/application';
import { LearnCli } from '../src/arcadia-cli';

class FakeEnricher implements EnricherInterface {
  calls = 0;
  checks = 0;
  notReady: string | undefined;
  constructor(
    readonly model = 'fake-model',
    private readonly worst = 400_000,
  ) {}
  ready(): Promise<void> {
    this.checks++;
    return this.notReady ? Promise.reject(new Error(this.notReady)) : Promise.resolve();
  }
  worstCaseMicros(): number {
    return this.worst;
  }
  expectedMicros(): number {
    return 50_000;
  }
  cacheKey(lesson: LessonText): string {
    return `${this.model}:${lesson.lessonId}`;
  }
  draft(lesson: LessonText): Promise<DraftOutcome> {
    this.calls++;
    const quote = lesson.body.split('\n')[0] ?? '';
    return Promise.resolve({
      kind: 'draft',
      costMicros: 30_000,
      draft: {
        summary: `About ${lesson.title}.`,
        checks: [{ prompt: 'Which?', choices: ['A', 'B'], answer: 0, explain: 'A.' }],
        cards: [1, 2, 3].map((n) => ({ front: `F${String(n)}`, back: 'B', quote })),
        exam: [{ prompt: 'Why?', choices: ['A', 'B'], answer: 1, explain: 'B.', quote }],
      },
    });
  }
}

const decks: EnricherInterface<DeckDraft> = {
  model: 'fake-model',
  ready: () => Promise.resolve(),
  worstCaseMicros: () => 400_000,
  expectedMicros: () => 50_000,
  cacheKey: (lesson) => `deck:${lesson.lessonId}`,
  draft: (lesson) =>
    Promise.resolve({
      kind: 'draft',
      costMicros: 20_000,
      draft: {
        slides: [{ title: lesson.title, section: '', points: ['One.', 'Two.', 'Three.'] }],
      },
    }),
};

const setup = async (enricher = new FakeEnricher()) => {
  const repo = await mkdtemp(join(tmpdir(), 'learn-enrich-'));
  const book = join(repo, 'content/generated/b');
  await mkdir(join(book, 'lessons'), { recursive: true });
  await mkdir(join(repo, 'content/sources/b'), { recursive: true });
  const lessons = ['one', 'two', 'three'].map((name, index) => ({
    id: `b/ch/${name}`,
    index,
    title: name,
    file: `lessons/${name}.md`,
  }));
  for (const l of lessons) {
    await writeFile(
      join(book, l.file),
      `---\nid: ${l.id}\n---\n\n# ${l.title}\n\nThe ${l.title} sentence.\nMore.\n`,
    );
  }
  await writeFile(
    join(book, 'manifest.json'),
    JSON.stringify({ chapters: [{ index: 0, lessons }] }),
  );
  const lines: string[] = [];
  const models: (string | undefined)[] = [];
  const routes: string[] = [];
  let stop: () => void = () => undefined;
  const opened: string[] = [];
  const cli = new LearnCli(
    repo,
    {},
    { log: (l) => lines.push(l), error: (l) => lines.push(`ERR ${l}`) },
    {
      enricher: (model, via) => {
        models.push(model);
        routes.push(via);
        return enricher;
      },
      deckEnricher: () => decks,
      untilStopped: () =>
        new Promise<void>((resolve) => {
          stop = resolve;
        }),
    },
  );
  return {
    repo,
    cli,
    lines,
    models,
    routes,
    enricher,
    opened,
    stop: () => {
      stop();
    },
    practice: () => readFile(join(repo, 'content/sources/b/practice.yaml'), 'utf8'),
  };
};

describe('arcadia slides and arcadia approve', () => {
  it('drafts a deck per lesson, then approves practice and decks that still check out', async () => {
    const { cli, lines, repo } = await setup();
    expect(await cli.main(['slides', 'b', '--yes'])).toBe(0);
    expect(await cli.main(['enrich', 'b', '--yes'])).toBe(0);
    const slides = await readFile(join(repo, 'content/sources/b/slides.yaml'), 'utf8');
    expect(slides.match(/^ +reviewed: false$/gm)).toHaveLength(3);
    const manifest = join(repo, 'content/generated/b/manifest.json');
    const kept = JSON.parse(await readFile(manifest, 'utf8')) as {
      chapters: { lessons: unknown[] }[];
    };
    kept.chapters[0]?.lessons.pop();
    await writeFile(manifest, JSON.stringify(kept));
    lines.length = 0;
    expect(await cli.main(['approve', 'b'])).toBe(1);
    expect(lines).toEqual([
      '  kept unreviewed: slides b/ch/three: no such lesson',
      '✘ b: approved 2 practice, 2 slide deck(s) and 0 assignment(s); 1 kept unreviewed',
    ]);
    expect(await cli.main(['approve', 'b', '--yes'])).toBe(2);
    expect(await cli.main(['approve', 'b', '--port', '9'])).toBe(2);
  });
});

describe('arcadia enrich', () => {
  it('prints the estimate and stops without --yes', async () => {
    const { cli, lines, enricher, models } = await setup();
    expect(await cli.main(['enrich', 'b', '--model', 'claude-sonnet-5-5'])).toBe(0);
    expect(lines).toEqual([
      'b: 3 lessons to draft (0 cached) with fake-model',
      '  expected ~$0.15, at most $1.20; cap $5.00',
      '  re-run with --yes to spend',
    ]);
    expect(enricher.calls).toBe(0);
    expect(models).toEqual(['claude-sonnet-5-5']);
  });

  it('drafts through Claude Code unless told to use the API', async () => {
    const { cli, routes, enricher } = await setup();
    expect(await cli.main(['enrich', 'b'])).toBe(0);
    expect(await cli.main(['enrich', 'b', '--via', 'api'])).toBe(0);
    expect(routes).toEqual(['claude-code', 'api']);
    expect(enricher.checks).toBe(0);
  });

  it('stops before spending when the sign-in check fails', async () => {
    const { cli, lines, enricher, repo } = await setup();
    enricher.notReady = 'Claude Code is not signed in: run `claude auth login`';
    expect(await cli.main(['enrich', 'b', '--yes'])).toBe(1);
    expect(lines.at(-1)).toBe('ERR Claude Code is not signed in: run `claude auth login`');
    expect(enricher.calls).toBe(0);
    await expect(readFile(join(repo, 'content/sources/b/practice.yaml'), 'utf8')).rejects.toThrow();
  });

  it('drafts with --yes and reports', async () => {
    const { cli, lines, enricher, practice } = await setup();
    expect(await cli.main(['enrich', 'b', '--yes', '--limit', '2'])).toBe(0);
    expect(enricher.calls).toBe(2);
    expect(lines.slice(-3)).toEqual([
      'drafted b/ch/one ($0.0300)',
      'drafted b/ch/two ($0.0300)',
      '✔ b: drafted 2, reused 0, failed 0, skipped 0; spent $0.06 of $5.00',
    ]);
    const text = await practice();
    expect(text).toContain('b/ch/one:\n    reviewed: false');
    expect(text).not.toContain('b/ch/three');
  });

  it('drafts only the lessons named and reuses the cache', async () => {
    const { cli, lines, enricher, repo } = await setup();
    expect(await cli.main(['enrich', 'b', '--yes', '--only', 'b/ch/three'])).toBe(0);
    await writeFile(
      join(repo, 'content/sources/b/practice.yaml'),
      'contract: arcadia.practice/v2\nlessons: {}\n',
    );
    expect(await cli.main(['enrich', 'b', '--yes', '--only', 'b/ch/three,b/ch/two'])).toBe(0);
    expect(enricher.calls).toBe(2);
    expect(lines.at(-1)).toBe(
      '✔ b: drafted 1, reused 1, failed 0, skipped 0; spent $0.03 of $5.00',
    );
  });

  it('reports lessons the cap left out', async () => {
    const { cli, lines } = await setup();
    expect(await cli.main(['enrich', 'b', '--yes', '--max-usd', '0.42'])).toBe(1);
    expect(lines.at(-1)).toBe(
      '✘ b: drafted 1, reused 0, failed 0, skipped 2; spent $0.03 of $0.42',
    );
  });

  it('refuses a cap smaller than one lesson worst case', async () => {
    const { cli, lines, enricher } = await setup();
    expect(await cli.main(['enrich', 'b', '--yes', '--max-usd', '0.1'])).toBe(1);
    expect(lines.at(-1)).toBe(
      'ERR cap $0.10 is below one lesson’s worst case ($0.40); raise --max-usd',
    );
    expect(enricher.calls).toBe(0);
  });

  it('says when there is nothing to draft', async () => {
    const { cli, lines } = await setup();
    expect(await cli.main(['enrich', 'b', '--yes', '--only', 'b/ch/none'])).toBe(0);
    expect(lines.at(-1)).toBe('b: nothing to draft');
    expect(await cli.main(['enrich', 'b', '--limit', '1'])).toBe(0);
    expect(lines.at(-3)).toBe('b: 1 lesson to draft (0 cached) with fake-model');
  });

  it('rejects bad arguments', async () => {
    const { cli, lines } = await setup();
    expect(await cli.main(['enrich'])).toBe(2);
    expect(await cli.main(['enrich', 'b', 'c'])).toBe(2);
    expect(await cli.main(['enrich', 'b', '--max-usd', 'lots'])).toBe(2);
    expect(await cli.main(['enrich', 'b', '--limit', '0'])).toBe(2);
    expect(await cli.main(['enrich', 'b', '--via', 'carrier-pigeon'])).toBe(2);
    expect(await cli.main(['review', 'b', '--via', 'api'])).toBe(2);
    expect(await cli.main(['review', 'b', '--port', '99999'])).toBe(2);
    expect(await cli.main(['import', 'b', '--yes'])).toBe(2);
    expect(lines.at(-1)).toMatch(/^ERR usage: arcadia check/);
    expect(await cli.main(['enrich', 'missing', '--yes'])).toBe(1);
    expect(lines.at(-1)).toMatch(/^ERR ✘ missing: /);
  });
});

describe('arcadia review', () => {
  it('serves the review screen until stopped', async () => {
    const s = await setup();
    await s.cli.main(['enrich', 'b', '--yes', '--limit', '1']);
    const done = s.cli.main(['review', 'b', '--port', '0']);
    await expect.poll(() => s.lines.find((l) => l.startsWith('Review b at '))).toBeTruthy();
    const url = (s.lines.find((l) => l.startsWith('Review b at ')) ?? '').replace(
      'Review b at ',
      '',
    );
    const page = await fetch(url);
    expect(await page.text()).toContain('The one sentence.');
    s.stop();
    expect(await done).toBe(0);
    expect(s.lines.at(-1)).toBe('Review closed.');
  });
});

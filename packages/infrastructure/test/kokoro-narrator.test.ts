import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { AudioEncodeJob } from '@arcadia/application';
import { KokoroNarrator, speakableText } from '../src/media/kokoro-narrator';
import { tempDir } from './helpers';

describe('speakableText', () => {
  it('keeps the punctuation a title or heading already has', () => {
    expect(speakableText('Done!', '## Is it so?')).toBe('Done!\n\nIs it so?');
  });

  it('reads the words and leaves out what cannot be spoken', () => {
    const markdown = [
      '## Why it matters',
      '',
      'See [the docs](https://x.test) and **this** `term`.[^1]',
      '',
      '```ts',
      'const hidden = 1;',
      '```',
      '',
      '| a | b |',
      '|---|---|',
      '',
      '![A figure](f.svg)',
      '',
      '$$',
      'x^2',
      '$$',
      '',
      '- First item',
      '1. Second item',
      '> A quoted line',
      '[CALLOUT]',
      '<em>Tagged</em> words and $x$ inline.',
      '',
      '[^1]: A footnote.',
    ].join('\n');
    expect(speakableText('The Title', markdown)).toBe(
      [
        'The Title.',
        'Why it matters.',
        'See the docs and this term.',
        'First item Second item A quoted line Tagged words and x inline.',
      ].join('\n\n'),
    );
  });
});

const fakeRunner = (stdout: string) => {
  const calls: { command: string; args: readonly string[] }[] = [];
  return {
    calls,
    run: async (command: string, args: readonly string[]) => {
      calls.push({ command, args });
      // speak.py writes its WAV to the argument after the text file.
      await writeFile(args[6] as string, 'wav');
      return stdout;
    },
  };
};
const fakeEncoder = () => {
  const jobs: AudioEncodeJob[] = [];
  return {
    jobs,
    encode: async (job: AudioEncodeJob) => {
      jobs.push(job);
      await writeFile(job.output, 'm4a');
    },
  };
};
const lesson = { lessonId: 'b/c/l', title: 'Start', body: 'Grace first.' };

describe('KokoroNarrator', () => {
  it('speaks the lesson with Kokoro, encodes it, and reuses it while the text is unchanged', async () => {
    const dir = await tempDir();
    const output = join(dir, 'b/c/l.m4a');
    const runner = fakeRunner('loading model\n12.5\n');
    const encoder = fakeEncoder();
    const narrator = new KokoroNarrator(runner, encoder, '/repo/tools/kokoro');
    expect(await narrator.narrate({ lesson, output })).toBe(12.5);
    const [call] = runner.calls;
    expect(call?.command).toBe('uv');
    expect(call?.args.slice(0, 5)).toEqual([
      'run',
      '--project',
      '/repo/tools/kokoro',
      'python',
      '/repo/tools/kokoro/speak.py',
    ]);
    expect(encoder.jobs).toEqual([{ input: `${output}.wav`, output, start: 0, seconds: 12.5 }]);
    expect((await readdir(join(dir, 'b/c'))).sort()).toEqual(['l.m4a', 'l.m4a.narration.json']);

    expect(await narrator.narrate({ lesson, output })).toBe(12.5);
    expect(runner.calls).toHaveLength(1);

    await narrator.narrate({ lesson: { ...lesson, body: 'Grace first, always.' }, output });
    expect(runner.calls).toHaveLength(2);
    expect(JSON.parse(await readFile(`${output}.narration.json`, 'utf8'))).toMatchObject({
      seconds: 12.5,
    });
  });

  it("speaks in the site's voice, and a new voice remakes the narration", async () => {
    const dir = await tempDir();
    const output = join(dir, 'b/c/l.m4a');
    const runner = fakeRunner('9\n');
    await new KokoroNarrator(runner, fakeEncoder(), '/k').narrate({ lesson, output });
    expect(runner.calls[0]?.args.at(-1)).toBe('am_michael');
    await new KokoroNarrator(runner, fakeEncoder(), '/k', 'af_heart').narrate({ lesson, output });
    expect(runner.calls).toHaveLength(2);
    expect(runner.calls[1]?.args.at(-1)).toBe('af_heart');
  });

  it('fails loudly when Kokoro returns no audio, and leaves no scratch files', async () => {
    const dir = await tempDir();
    const output = join(dir, 'l.m4a');
    await writeFile(`${output}.narration.json`, 'not json');
    const narrator = new KokoroNarrator(fakeRunner('oops\n'), fakeEncoder(), '/k');
    await expect(narrator.narrate({ lesson, output })).rejects.toThrow(
      'Kokoro gave no audio for b/c/l',
    );
    expect(await readdir(dir)).toEqual(['l.m4a.narration.json']);
  });
});

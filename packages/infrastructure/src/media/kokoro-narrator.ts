// Narration for lessons no audiobook covers: Kokoro (tools/kokoro/speak.py), a small
// text-to-speech model run locally through uv for $0. It needs Apple silicon (MLX).
// The lesson's Markdown becomes plain spoken text here; Kokoro writes a WAV; the shared
// encoder turns it into the same small mono AAC as the audiobook clips. A narration is
// remade only when its spoken text changes: `<output>.narration.json` keeps its hash.
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { AudioEncoderInterface, NarrationJob, NarratorInterface } from '@arcadia/application';
import type { CommandRunnerInterface } from '../system/interfaces/command-runner.interface';

/** The voice narrations use unless the site's config names another (narration.voice). */
export const KOKORO_VOICE = 'am_michael';
/** Part of every narration's hash, so a new model or voice remakes every narration. */
const voiceKey = (voice: string) => `Kokoro-82M-bf16/${voice}/1.0`;

const finished = (line: string) => (/[.!?:;]$/.test(line) ? line : `${line}.`);

/** A lesson's Markdown as words to be read aloud: no code, tables, figures, math or links. */
export function speakableText(title: string, markdown: string): string {
  const kept = markdown
    .replace(/^```[\s\S]*?^```\s*$/gm, '')
    .replace(/^\$\$[\s\S]*?^\$\$\s*$/gm, '')
    .split('\n')
    .filter((line) => !/^\s*(\||!\[|\[\/?CALLOUT\]|\[\^[^\]]+\]:)/.test(line))
    .map((line) => {
      const heading = /^#{1,6}\s+(.*)$/.exec(line);
      return heading ? `\n${finished((heading[1] as string).trim())}\n` : line;
    })
    .join('\n');
  const paragraphs = kept.split(/\n\s*\n/).map((paragraph) =>
    paragraph
      .replace(/\[\^[^\]]+\]/g, '')
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/<[^>]+>/g, '')
      .replace(/^\s*(?:[-*+]|\d+\.)\s+/gm, '')
      .replace(/^\s*>\s?/gm, '')
      .replace(/\$([^$]+)\$/g, '$1')
      .replace(/[*_`]/g, '')
      .replace(/\s+/g, ' ')
      .trim(),
  );
  return [finished(title.trim()), ...paragraphs.filter(Boolean)].join('\n\n');
}

interface NarrationRecord {
  readonly sha256: string;
  readonly seconds: number;
}

const readRecord = async (path: string): Promise<NarrationRecord | null> => {
  try {
    return JSON.parse(await readFile(path, 'utf8')) as NarrationRecord;
  } catch {
    return null;
  }
};

export class KokoroNarrator implements NarratorInterface {
  constructor(
    private readonly runner: CommandRunnerInterface,
    private readonly encoder: AudioEncoderInterface,
    /** The uv project holding speak.py (tools/kokoro). */
    private readonly project: string,
    /** A Kokoro voice name, such as am_michael or af_heart. */
    private readonly voice: string = KOKORO_VOICE,
  ) {}

  async narrate({ lesson, output }: NarrationJob): Promise<number> {
    const text = speakableText(lesson.title, lesson.body);
    const sha256 = createHash('sha256')
      .update(`${voiceKey(this.voice)}\n${text}`)
      .digest('hex');
    const recordPath = `${output}.narration.json`;
    const record = await readRecord(recordPath);
    if (record?.sha256 === sha256 && existsSync(output)) return record.seconds;

    await mkdir(dirname(output), { recursive: true });
    const textPath = `${output}.txt`;
    const wav = `${output}.wav`;
    await writeFile(textPath, text);
    try {
      const speak = join(this.project, 'speak.py');
      const stdout = await this.runner.run('uv', [
        'run',
        '--project',
        this.project,
        'python',
        speak,
        textPath,
        wav,
        this.voice,
      ]);
      const seconds = Number(stdout.trim().split('\n').at(-1));
      if (!(seconds > 0)) throw new Error(`Kokoro gave no audio for ${lesson.lessonId}`);
      await this.encoder.encode({ input: wav, output, start: 0, seconds });
      await writeFile(recordPath, `${JSON.stringify({ sha256, seconds })}\n`);
      return seconds;
    } finally {
      await rm(textPath, { force: true });
      await rm(wav, { force: true });
    }
  }
}

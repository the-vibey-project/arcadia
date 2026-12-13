// Small, fast-starting web audio: mono AAC at 64 kb/s (about 29 MB an hour; speech loses
// nothing audible), with the index at the front so playback starts before the download
// ends. A lesson clip starts at its place in the chapter's track (`-ss` before `-i`, so
// ffmpeg seeks instead of decoding up to it), fades in when it starts mid-track, and fades
// out over its last two seconds, since clip edges are estimates, not sentence breaks.
import { mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import type { AudioEncodeJob, AudioEncoderInterface } from '@arcadia/application';
import type { CommandRunnerInterface } from '../system/interfaces/command-runner.interface';

const FADE_IN_SECONDS = 0.5;
const FADE_OUT_SECONDS = 2;

export class FfmpegAudioEncoder implements AudioEncoderInterface {
  constructor(
    private readonly runner: CommandRunnerInterface,
    private readonly binary = 'ffmpeg',
  ) {}

  async encode(job: AudioEncodeJob): Promise<void> {
    await mkdir(dirname(job.output), { recursive: true });
    const fadeOutAt = Math.max(0, job.seconds - FADE_OUT_SECONDS);
    const fades = [
      ...(job.start > 0 ? [`afade=t=in:d=${String(FADE_IN_SECONDS)}`] : []),
      `afade=t=out:st=${String(fadeOutAt)}:d=${String(FADE_OUT_SECONDS)}`,
    ];
    await this.runner.run(this.binary, [
      '-y',
      '-v',
      'error',
      ...(job.start > 0 ? ['-ss', String(job.start)] : []),
      '-i',
      job.input,
      '-t',
      String(job.seconds),
      '-af',
      fades.join(','),
      '-vn',
      '-ac',
      '1',
      '-c:a',
      'aac',
      '-b:a',
      '64k',
      '-movflags',
      '+faststart',
      job.output,
    ]);
  }
}

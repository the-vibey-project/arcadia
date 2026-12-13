// A pure-JavaScript reader of audio headers, so neither CI nor a laptop needs ffmpeg just
// to learn how long each chapter is. The header (or a VBR Xing frame) usually says; only a
// file without one is scanned end to end.
import { parseFile } from 'music-metadata';
import type { AudioProbeInterface } from './interfaces/audio-probe.interface';

type Parse = (
  path: string,
  options: { duration: boolean; skipCovers: boolean },
) => Promise<{
  format: { duration?: number | undefined };
}>;

export class MusicMetadataProbe implements AudioProbeInterface {
  constructor(private readonly parse: Parse = parseFile) {}

  async durationSeconds(path: string): Promise<number> {
    const quick = await this.parse(path, { duration: false, skipCovers: true });
    const seconds =
      quick.format.duration ??
      (await this.parse(path, { duration: true, skipCovers: true })).format.duration;
    if (seconds === undefined) throw new RangeError(`${path}: audio length could not be read`);
    // Milliseconds are plenty, and keep audio-index.json stable across runs.
    return Math.round(seconds * 1000) / 1000;
  }
}

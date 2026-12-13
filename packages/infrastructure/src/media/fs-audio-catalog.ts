import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import type { AudioTrack } from '@arcadia/domain';
import type { AudioCatalogInterface } from '@arcadia/application';
import { naturalOrder } from '../content/markdown-reader';
import { MusicMetadataProbe } from './music-metadata-probe';
import type { AudioProbeInterface } from './interfaces/audio-probe.interface';

export const AUDIO_FILE = /\.(mp3|m4a|m4b|aac|ogg|opus|flac|wav)$/i;

/** Lists a folder's audio tracks in natural order, with their lengths. */
export class FsAudioCatalog implements AudioCatalogInterface {
  constructor(private readonly probe: AudioProbeInterface = new MusicMetadataProbe()) {}

  async list(dir: string): Promise<AudioTrack[]> {
    const names = (await readdir(dir)).filter((n) => AUDIO_FILE.test(n)).sort(naturalOrder);
    const tracks: AudioTrack[] = [];
    for (const file of names) {
      tracks.push({ file, durationSeconds: await this.probe.durationSeconds(join(dir, file)) });
    }
    return tracks;
  }
}

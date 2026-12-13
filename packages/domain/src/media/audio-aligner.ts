// Pairs each chapter with its audiobook track. Titles are no help (the audio files are
// named "02-01-autism-chap-1", the chapter "The Clinical Definition and Why Labels Matter"),
// but both sides carry the manuscript file's number: the chapter as its `sourceKey`, the
// track inside its name. The pattern's first capture group pulls that number out.
import type {
  AlignableChapter,
  AudioAlignerInterface,
  AudioAlignment,
  AudioTrack,
  ChapterTrack,
} from './interfaces/audio-aligner.interface';

/** `<track number>-<manuscript number>-<slug>`, as the audiobook pipeline names files. */
export const DEFAULT_AUDIO_KEY_PATTERN = /^\d+-(\d+)-/;

// "01" and "1" name the same chapter.
const normalize = (key: string) => (/^\d+$/.test(key) ? String(Number(key)) : key);

export class AudioAligner implements AudioAlignerInterface {
  constructor(private readonly keyPattern: RegExp = DEFAULT_AUDIO_KEY_PATTERN) {}

  align(chapters: readonly AlignableChapter[], tracks: readonly AudioTrack[]): AudioAlignment {
    const byKey = new Map<string, AudioTrack>();
    const unmatchedTracks: string[] = [];
    for (const track of tracks) {
      const key = this.keyPattern.exec(track.file)?.[1];
      if (key === undefined) {
        unmatchedTracks.push(track.file);
        continue;
      }
      const clash = byKey.get(normalize(key));
      if (clash) {
        throw new RangeError(`audio tracks ${clash.file} and ${track.file} share key ${key}`);
      }
      byKey.set(normalize(key), track);
    }

    const matched: ChapterTrack[] = [];
    const chaptersWithoutAudio: string[] = [];
    for (const chapter of chapters) {
      const key = chapter.sourceKey === undefined ? undefined : normalize(chapter.sourceKey);
      const track = key === undefined ? undefined : byKey.get(key);
      if (key === undefined || track === undefined) {
        chaptersWithoutAudio.push(chapter.id);
        continue;
      }
      byKey.delete(key);
      matched.push({
        chapterId: chapter.id,
        track: track.file,
        durationSeconds: track.durationSeconds,
      });
    }
    unmatchedTracks.push(...[...byKey.values()].map((t) => t.file));
    return { matched, unmatchedTracks, chaptersWithoutAudio };
  }
}

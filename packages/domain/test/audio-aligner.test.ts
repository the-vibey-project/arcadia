import { describe, expect, it } from 'vitest';
import { AudioAligner } from '../src/media/audio-aligner';

const track = (file: string, durationSeconds = 600) => ({ file, durationSeconds });

describe('AudioAligner', () => {
  it('pairs chapters and tracks on the manuscript number, ignoring credits', () => {
    const alignment = new AudioAligner().align(
      [
        { id: 'b/intro', sourceKey: '00' },
        { id: 'b/one', sourceKey: '01' },
        { id: 'b/workbook', sourceKey: '36' },
        { id: 'b/untagged' },
      ],
      [
        track('00-opening-credits.mp3', 30),
        track('01-00-intro.mp3', 900),
        track('02-01-chap-1.mp3', 1200),
        track('37-37-what-now.mp3', 300),
      ],
    );
    expect(alignment.matched).toEqual([
      { chapterId: 'b/intro', track: '01-00-intro.mp3', durationSeconds: 900 },
      { chapterId: 'b/one', track: '02-01-chap-1.mp3', durationSeconds: 1200 },
    ]);
    expect(alignment.chaptersWithoutAudio).toEqual(['b/workbook', 'b/untagged']);
    expect(alignment.unmatchedTracks).toEqual(['00-opening-credits.mp3', '37-37-what-now.mp3']);
  });

  it('takes a custom pattern and matches non-numeric keys exactly', () => {
    const alignment = new AudioAligner(/^(\w+)\.m4a$/).align(
      [{ id: 'b/prologue', sourceKey: 'prologue' }],
      [track('prologue.m4a')],
    );
    expect(alignment.matched).toHaveLength(1);
  });

  it('refuses two tracks for one chapter rather than guessing', () => {
    expect(() => new AudioAligner().align([], [track('01-01-a.mp3'), track('02-1-b.mp3')])).toThrow(
      'audio tracks 01-01-a.mp3 and 02-1-b.mp3 share key 1',
    );
  });
});

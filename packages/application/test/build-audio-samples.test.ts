import { describe, expect, it } from 'vitest';
import { BuildAudioSamples } from '../src/build-audio-samples';
import type { AudioEncodeJob, NarrationJob } from '../src/interfaces/audio-sample-ports.interface';

const target = {
  samplePath: (lessonId: string) => `/media/${lessonId}.m4a`,
  trackPath: (track: string) => `/drive/${track}`,
};
const recorder = () => {
  const jobs: AudioEncodeJob[] = [];
  return {
    jobs,
    encode: (job: AudioEncodeJob) => {
      jobs.push(job);
      return Promise.resolve();
    },
  };
};
const voice = (seconds = 61) => {
  const jobs: NarrationJob[] = [];
  return {
    jobs,
    narrate: (job: NarrationJob) => {
      jobs.push(job);
      return Promise.resolve(seconds);
    },
  };
};
const text = (lessonId: string) => ({ lessonId, title: lessonId, body: `Body of ${lessonId}.` });

describe('BuildAudioSamples', () => {
  it('cuts each lesson from the audiobook, free and Pro chapters alike', async () => {
    const encoder = recorder();
    const narrator = voice();
    const result = await new BuildAudioSamples(encoder, target, narrator).run({
      bookSlug: 'b',
      chapters: [
        { id: 'b/intro', index: 0, lessons: [{ id: 'b/intro/a' }, { id: 'b/intro/b' }] },
        { id: 'b/one', index: 1, lessons: [{ id: 'b/one/a' }] },
      ],
      audio: [
        {
          chapterId: 'b/intro',
          track: '01-00-intro.mp3',
          durationSeconds: 900,
          publishSeconds: 'full',
          clips: [
            { lessonId: 'b/intro/a', start: 0, seconds: 200 },
            { lessonId: 'b/intro/b', start: 198.5, seconds: 100 },
          ],
        },
        {
          chapterId: 'b/one',
          track: '02-01-one.mp3',
          durationSeconds: 900,
          publishSeconds: 'full',
          clips: [{ lessonId: 'b/one/a', start: 0, seconds: 900 }],
        },
      ],
      texts: [text('b/intro/a'), text('b/intro/b'), text('b/one/a')],
    });
    expect(encoder.jobs).toEqual([
      { input: '/drive/01-00-intro.mp3', output: '/media/b/intro/a.m4a', start: 0, seconds: 200 },
      {
        input: '/drive/01-00-intro.mp3',
        output: '/media/b/intro/b.m4a',
        start: 198.5,
        seconds: 100,
      },
      { input: '/drive/02-01-one.mp3', output: '/media/b/one/a.m4a', start: 0, seconds: 900 },
    ]);
    expect(narrator.jobs).toEqual([]);
    expect(result).toEqual({
      written: [
        {
          lessonId: 'b/intro/a',
          chapterIndex: 0,
          key: 'audio/b/intro/a.m4a',
          path: '/media/b/intro/a.m4a',
          seconds: 200,
        },
        {
          lessonId: 'b/intro/b',
          chapterIndex: 0,
          key: 'audio/b/intro/b.m4a',
          path: '/media/b/intro/b.m4a',
          seconds: 100,
        },
        {
          lessonId: 'b/one/a',
          chapterIndex: 1,
          key: 'audio/b/one/a.m4a',
          path: '/media/b/one/a.m4a',
          seconds: 900,
        },
      ],
      narrated: [],
      skipped: [],
    });
  });

  it('speaks every lesson the audiobook does not cover, and skips one with no text', async () => {
    const encoder = { encode: () => Promise.reject(new Error('should not encode')) };
    const narrator = voice(75);
    const result = await new BuildAudioSamples(encoder, target, narrator).run({
      bookSlug: 'b',
      chapters: [
        { id: 'b/intro', index: 0, lessons: [{ id: 'b/intro/a' }] },
        { id: 'b/two', index: 2, lessons: [{ id: 'b/two/a' }, { id: 'b/two/gone' }] },
      ],
      audio: [
        { chapterId: 'b/intro', track: 't.mp3', durationSeconds: 9, publishSeconds: 0, clips: [] },
      ],
      texts: [text('b/intro/a'), text('b/two/a')],
    });
    expect(narrator.jobs).toEqual([
      { lesson: text('b/intro/a'), output: '/media/b/intro/a.m4a' },
      { lesson: text('b/two/a'), output: '/media/b/two/a.m4a' },
    ]);
    expect(result.written.map((w) => [w.lessonId, w.seconds, w.free])).toEqual([
      ['b/intro/a', 75, undefined],
      ['b/two/a', 75, undefined],
    ]);
    expect(result.narrated).toEqual(['b/intro/a', 'b/two/a']);
    expect(result.skipped).toEqual(['b/two/gone']);
  });

  it('marks every lesson of an all-free book free', async () => {
    const result = await new BuildAudioSamples(recorder(), target, voice()).run({
      bookSlug: 'b',
      allFree: true,
      chapters: [{ id: 'b/five', index: 5, lessons: [{ id: 'b/five/a' }] }],
      audio: [],
      texts: [text('b/five/a')],
    });
    expect(result.written[0]).toMatchObject({ lessonId: 'b/five/a', chapterIndex: 5, free: true });
  });
});

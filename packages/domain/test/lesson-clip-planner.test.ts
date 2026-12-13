import { describe, expect, it } from 'vitest';
import { CLIP_LEAD_IN_SECONDS, LessonClipPlanner } from '../src/media/lesson-clip-planner';

const planner = new LessonClipPlanner();

describe('LessonClipPlanner', () => {
  it('places each lesson by its share of the chapter, opening a moment early', () => {
    const clips = planner.plan(600, [
      { id: 'a', words: 100, audioSeconds: 'full' },
      { id: 'b', words: 300, audioSeconds: 'full' },
      { id: 'c', words: 100, audioSeconds: 'full' },
    ]);
    expect(clips).toEqual([
      { lessonId: 'a', start: 0, seconds: 120 },
      { lessonId: 'b', start: 120 - CLIP_LEAD_IN_SECONDS, seconds: 360 + CLIP_LEAD_IN_SECONDS },
      { lessonId: 'c', start: 480 - CLIP_LEAD_IN_SECONDS, seconds: 120 + CLIP_LEAD_IN_SECONDS },
    ]);
  });

  it('cuts each clip to what the rights allow, and leaves out lessons allowed none', () => {
    const clips = planner.plan(1532.761, [
      { id: 'a', words: 700, audioSeconds: 300 },
      { id: 'b', words: 700, audioSeconds: 0 },
      { id: 'c', words: 700, audioSeconds: 100 },
    ]);
    expect(clips).toEqual([
      { lessonId: 'a', start: 0, seconds: 300 },
      { lessonId: 'c', start: 1020.3, seconds: 100 },
    ]);
  });

  it('shares the track evenly when the lessons have no words', () => {
    expect(
      planner.plan(90, [
        { id: 'a', words: 0, audioSeconds: 'full' },
        { id: 'b', words: 0, audioSeconds: 'full' },
      ]),
    ).toEqual([
      { lessonId: 'a', start: 0, seconds: 45 },
      { lessonId: 'b', start: 43.5, seconds: 46.5 },
    ]);
  });
});

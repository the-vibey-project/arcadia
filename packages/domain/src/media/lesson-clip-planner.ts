// Finds where each lesson is read in its chapter's recording. The audiobook has no lesson
// markers, but a narrator reads at a steady pace, so a lesson that starts 40% of the way
// through the chapter's words starts about 40% of the way through the track. Each clip
// opens a moment early, so an estimate that runs slightly late never clips the first word,
// and is then cut to what the rights allow.
import type {
  ClipLesson,
  LessonClip,
  LessonClipPlannerInterface,
} from './interfaces/lesson-clip.interface';

/** How much earlier than the estimate a clip starts. */
export const CLIP_LEAD_IN_SECONDS = 1.5;

const tenths = (seconds: number) => Math.round(seconds * 10) / 10;

export class LessonClipPlanner implements LessonClipPlannerInterface {
  plan(durationSeconds: number, lessons: readonly ClipLesson[]): LessonClip[] {
    const total = lessons.reduce((n, l) => n + l.words, 0);
    // With no words to go by (a chapter of headings only), share the track evenly.
    const weight = (l: ClipLesson) => (total > 0 ? l.words / total : 1 / lessons.length);
    const clips: LessonClip[] = [];
    let before = 0;
    for (const lesson of lessons) {
      const from = durationSeconds * before;
      before += weight(lesson);
      const to = durationSeconds * before;
      const start = Math.max(0, from - CLIP_LEAD_IN_SECONDS);
      const span = to - start;
      const seconds = lesson.audioSeconds === 'full' ? span : Math.min(span, lesson.audioSeconds);
      if (tenths(seconds) > 0)
        clips.push({ lessonId: lesson.id, start: tenths(start), seconds: tenths(seconds) });
    }
    return clips;
  }
}

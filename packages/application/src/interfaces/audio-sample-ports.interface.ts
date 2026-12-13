import type { ChapterAudio } from './import-ports.interface';
import type { LessonText } from './enrich-ports.interface';

/** One encode: `seconds` of a track from `start`, as small mono AAC. */
export interface AudioEncodeJob {
  readonly input: string;
  readonly output: string;
  readonly start: number;
  readonly seconds: number;
}

export interface AudioEncoderInterface {
  encode(job: AudioEncodeJob): Promise<void>;
}

/** One lesson to speak aloud, written to `output` as small mono AAC. */
export interface NarrationJob {
  readonly lesson: LessonText;
  readonly output: string;
}

/** Speaks a lesson with a generated voice, for lessons no audiobook covers. */
export interface NarratorInterface {
  /** Returns the narration's length in seconds. */
  narrate(job: NarrationJob): Promise<number>;
}

/** Where a lesson's narration is written, and where the source tracks live. */
export interface AudioSampleTargetInterface {
  samplePath(lessonId: string): string;
  trackPath(track: string): string;
}

export interface BuildAudioSamplesRequest {
  readonly bookSlug: string;
  readonly chapters: readonly {
    readonly id: string;
    readonly index: number;
    readonly lessons: readonly { readonly id: string }[];
  }[];
  readonly audio: readonly ChapterAudio[];
  /** Each lesson's text, for the narrator. */
  readonly texts: readonly LessonText[];
  /** The book frees every chapter (`access: all`). */
  readonly allFree?: boolean;
}

/** One encoded clip: where it was written and the key it is published under. */
export interface EncodedSample {
  readonly lessonId: string;
  readonly chapterIndex: number;
  /** See MediaEntry.free. */
  readonly free?: boolean;
  readonly key: string;
  readonly path: string;
  readonly seconds: number;
}

export interface BuildAudioSamplesResult {
  /** Every lesson's narration, in book order. */
  readonly written: readonly EncodedSample[];
  /** Lessons spoken by the narrator because no audiobook stretch covers them. */
  readonly narrated: readonly string[];
  /** Lessons with neither a clip nor any text to speak. */
  readonly skipped: readonly string[];
}

export interface BuildAudioSamplesInterface {
  run(request: BuildAudioSamplesRequest): Promise<BuildAudioSamplesResult>;
}

/** One audiobook file as staged: its name and its length. */
export interface AudioTrack {
  readonly file: string;
  readonly durationSeconds: number;
}

export interface AlignableChapter {
  readonly id: string;
  readonly sourceKey?: string;
}

export interface ChapterTrack {
  readonly chapterId: string;
  readonly track: string;
  readonly durationSeconds: number;
}

export interface AudioAlignment {
  readonly matched: readonly ChapterTrack[];
  /** Credits, a missing chapter's file, or anything else with no chapter to go with. */
  readonly unmatchedTracks: readonly string[];
  /** Chapters the audiobook leaves out (a workbook or bibliography is often not read). */
  readonly chaptersWithoutAudio: readonly string[];
}

export interface AudioAlignerInterface {
  align(chapters: readonly AlignableChapter[], tracks: readonly AudioTrack[]): AudioAlignment;
}

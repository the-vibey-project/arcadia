import type {
  BookRights,
  CourseChapterRef,
  GroupSession,
  GuideSessionSource,
} from '@arcadia/domain';

/** Reads a discussion guide from a staged manuscript file into its sessions. */
export interface StudyGuideReaderInterface {
  read(path: string): Promise<GuideSessionSource[]>;
}

/** What the site build reads to offer small-group mode for one book. */
export interface GroupGuide {
  readonly contract: 'arcadia.group-guide/v1';
  readonly bookSlug: string;
  readonly generatedOn: string;
  /** Whether the guide's own words are included (the book's text may be published in full). */
  readonly textIncluded: boolean;
  readonly sessions: readonly GroupSession[];
}

export interface GroupGuideWriterInterface {
  write(guide: GroupGuide): Promise<void>;
}

export interface ImportStudyGuideRequest {
  readonly bookSlug: string;
  readonly guidePath: string;
  readonly chapters: readonly CourseChapterRef[];
  readonly rights: BookRights;
}

export interface ImportStudyGuideResult {
  readonly sessions: number;
  readonly textIncluded: boolean;
  readonly unresolved: readonly string[];
}

export interface ImportStudyGuideInterface {
  run(request: ImportStudyGuideRequest): Promise<ImportStudyGuideResult>;
}

import type { AudioTrack } from '@arcadia/domain';

/** One book's line in `content/sources/catalog.yaml`, with its roots already resolved. */
export interface StageEntry {
  readonly bookSlug: string;
  /** Absolute folder holding the manuscript files. */
  readonly manuscript: string;
  /** Globs on file names inside `manuscript`; a file must match one and no `exclude`. */
  readonly include: readonly string[];
  readonly exclude: readonly string[];
  /**
   * An explicit, ordered list of paths inside `manuscript` (subfolders allowed), for a
   * course curated from several files. When given, `include` and `exclude` are not used
   * and the files are staged in this order.
   */
  readonly files?: readonly string[];
  /** Absolute folder of audiobook tracks. They are indexed, never copied into the repo. */
  readonly audio?: string;
}

/** One file to stage: its path inside the manuscript folder, and its staged name. */
export interface StagedFile {
  readonly from: string;
  readonly to: string;
}

/** Copies allow-listed manuscript files into `content/sources/<book>/manuscript/`. */
export interface SourceStagerInterface {
  list(dir: string, include: readonly string[], exclude: readonly string[]): Promise<string[]>;
  copy(dir: string, files: readonly StagedFile[], bookSlug: string): Promise<void>;
}

/** Lists a folder's audio tracks with their durations. */
export interface AudioCatalogInterface {
  list(dir: string): Promise<AudioTrack[]>;
}

/** `content/sources/<book>/audio-index.json`: the committed stand-in for the audio files. */
export interface AudioIndexInterface {
  write(bookSlug: string, tracks: readonly AudioTrack[]): Promise<void>;
  read(bookSlug: string): Promise<AudioTrack[] | undefined>;
}

export interface StageBookResult {
  readonly bookSlug: string;
  readonly files: readonly string[];
  readonly tracks: number;
}

export interface StageBookInterface {
  run(entry: StageEntry): Promise<StageBookResult>;
}

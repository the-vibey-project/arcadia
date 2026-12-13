import type { SourceDocument } from './segmentation.interface';

/**
 * Where a source's relative links point once its text leaves its repository: the published
 * URL of the folder the files came from, and, for a course curated from several folders,
 * the folder of each staged file by its source key (`09` → `.../docs/adr/`).
 */
export interface LinkBases {
  readonly base: string;
  readonly byKey?: Readonly<Record<string, string>>;
}

export interface LinkRebaserInterface {
  /** The document with every relative link and image resolved against its file's folder. */
  rebase(document: SourceDocument, bases: LinkBases): SourceDocument;
}

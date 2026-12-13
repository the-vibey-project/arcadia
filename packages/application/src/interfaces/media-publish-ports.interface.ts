import type { EncodedSample } from './audio-sample-ports.interface';
import type { MediaEntry } from './media-ports.interface';

/** content/generated/<book>/media.json: what is published, reviewed like the lessons. */
export interface MediaIndexFile {
  readonly contract: 'arcadia.media-index/v1';
  readonly bookSlug: string;
  readonly items: readonly MediaEntry[];
}

export interface MediaIndexStoreInterface {
  /** Fingerprints each encoded file (size, SHA-256) and writes the book's media.json. */
  write(bookSlug: string, samples: readonly EncodedSample[]): Promise<MediaIndexFile>;
}

export interface MediaUploaderInterface {
  put(key: string, path: string): Promise<void>;
}

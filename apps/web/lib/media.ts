// The Worker's view of published audio: a few lines per chapter, compiled at build time, so
// finding a chapter's file costs no D1 or R2 read.
import items from '../.content/media.json';
import type { MediaEntry } from '@arcadia/application';
import { CatalogMediaIndex } from '@arcadia/infrastructure/edge';

// Annotated, not asserted: TypeScript types a JSON import from its contents, so this line
// fails to compile if media.json ever stops matching MediaEntry.
const entries: readonly MediaEntry[] = items;

export const mediaIndex = new CatalogMediaIndex(entries);

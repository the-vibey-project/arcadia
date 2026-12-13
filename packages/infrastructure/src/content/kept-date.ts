// generatedOn records when generated content last changed, not when the import last ran.
// Without this, every import on a new day rewrites each manifest's date and nothing else,
// and the import workflow opens a pull request with no real change in it.
import { readFile } from 'node:fs/promises';

const undated = (value: Record<string, unknown>) => JSON.stringify({ ...value, generatedOn: '' });

/** The record to write: with the file's earlier date when the date is all that differs. */
export async function keepDateIfUnchanged<T extends { generatedOn: string }>(
  path: string,
  next: T,
): Promise<T> {
  let previous: Record<string, unknown>;
  try {
    previous = JSON.parse(await readFile(path, 'utf8')) as Record<string, unknown>;
  } catch {
    return next;
  }
  const same = undated(previous) === undated(next) && typeof previous.generatedOn === 'string';
  return same ? { ...next, generatedOn: previous.generatedOn as T['generatedOn'] } : next;
}

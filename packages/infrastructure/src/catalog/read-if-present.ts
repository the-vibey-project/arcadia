// The text of a file, or null when it does not exist yet; any other read error is real.
import { readFile } from 'node:fs/promises';

export async function readIfPresent(path: string): Promise<string | null> {
  try {
    return await readFile(path, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    return null;
  }
}

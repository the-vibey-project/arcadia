// A free lesson's body (HTML, slides, practice), kept out of the Worker bundle. The build
// writes it to public/_lessons/<id>.json, which ships as a static asset. Lesson pages are
// prerendered in Node, where this reads the file from disk; the Worker then serves the
// prerendered page and never runs this. Should the Worker ever render a lesson itself, the
// read fails (its filesystem has no such file) and the body comes from ASSETS instead.
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { env } from 'cloudflare:workers';
import type { LessonBody } from './catalog-types';

export const lessonBodyPath = (lessonId: string) => `/_lessons/${lessonId}.json`;

export async function loadLessonBody(lessonId: string): Promise<LessonBody> {
  try {
    const file = join(process.cwd(), 'public', lessonBodyPath(lessonId));
    // The id is a catalog lesson's (findLesson matched the route against the catalog),
    // never raw request input.
    // eslint-disable-next-line security/detect-non-literal-fs-filename
    return JSON.parse(await readFile(file, 'utf8')) as LessonBody;
  } catch {
    const response = await env.ASSETS.fetch(`https://assets.invalid${lessonBodyPath(lessonId)}`);
    if (!response.ok)
      throw new Error(`lesson body missing: ${lessonId} (${String(response.status)})`);
    return response.json<LessonBody>();
  }
}

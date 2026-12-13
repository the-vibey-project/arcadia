// Which staged essay file each Faith & Technology lesson came from, so its canonical URL can
// credit the portfolio (docs/superpowers/specs/2026-12-12-seo-leo-design.md, decision 1). The
// importer keeps the essay's front-matter title as the lesson title, so the title is the key.
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { parse } from 'yaml';

export interface EssayFile {
  readonly name: string;
  readonly title: string;
}

const FRONT_MATTER = /^---\n([\s\S]*?)\n---/;

/** The front-matter title of every Markdown file in a staged manuscript folder. */
export async function essayTitles(dir: string): Promise<EssayFile[]> {
  const names = (await readdir(dir)).filter((n) => n.endsWith('.md')).sort();
  const files: EssayFile[] = [];
  for (const name of names) {
    const head = FRONT_MATTER.exec(await readFile(join(dir, name), 'utf8'))?.[1];
    const title = head === undefined ? undefined : (parse(head) as { title?: unknown }).title;
    if (typeof title === 'string') files.push({ name, title });
  }
  return files;
}

/** Lesson id → file name; throws naming the lesson or the shared title when it cannot tell. */
export function matchEssays(
  lessons: readonly { readonly id: string; readonly title: string }[],
  files: readonly EssayFile[],
): Map<string, string> {
  const byTitle = new Map<string, string[]>();
  for (const f of files) byTitle.set(f.title, [...(byTitle.get(f.title) ?? []), f.name]);
  const found = new Map<string, string>();
  for (const lesson of lessons) {
    const names = byTitle.get(lesson.title) ?? [];
    if (names.length === 0) {
      throw new Error(`${lesson.id}: no staged essay is titled "${lesson.title}"`);
    }
    if (names.length > 1) {
      throw new Error(`"${lesson.title}" is the title of ${names.join(' and ')}`);
    }
    found.set(lesson.id, names[0] as string);
  }
  return found;
}

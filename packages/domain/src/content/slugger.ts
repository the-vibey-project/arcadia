const MAX_SLUG = 60;

/** Turns headings into URL-safe, ASCII, readable slugs and keeps them unique per scope. */
export class Slugger {
  readonly #seen = new Map<string, number>();

  static slugify(text: string, fallback = 'section'): string {
    const slug = text
      .normalize('NFKD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, MAX_SLUG)
      .replace(/-+$/, '');
    return slug || fallback;
  }

  /** Same heading twice in one scope gets `-2`, `-3`, ... so IDs never collide. */
  unique(text: string, fallback?: string): string {
    const base = Slugger.slugify(text, fallback);
    const count = (this.#seen.get(base) ?? 0) + 1;
    this.#seen.set(base, count);
    return count === 1 ? base : `${base}-${count}`;
  }
}

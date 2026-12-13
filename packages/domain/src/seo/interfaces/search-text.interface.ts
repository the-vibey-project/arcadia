/** A page for sitemap.xml: a site path (starting with `/`) and the day it last changed. */
export interface SitemapEntry {
  readonly path: string;
  readonly lastmod?: string;
}

/** llms.txt (llmstxt.org): a title, a one-paragraph summary, and sections of links. */
export interface LlmsDoc {
  readonly title: string;
  readonly summary: string;
  readonly sections: readonly {
    readonly title: string;
    readonly links: readonly {
      readonly title: string;
      readonly path: string;
      readonly note?: string;
    }[];
  }[];
}

export interface SearchTextInterface {
  description(text: string, max?: number): string;
  robots(origin: string): string;
  sitemap(origin: string, entries: readonly SitemapEntry[]): string;
  llms(origin: string, doc: LlmsDoc): string;
  jsonLd(value: unknown): string;
}

export interface OriginalUrlsInterface {
  essay(base: string, fileName: string): string;
  doc(base: string, files: readonly string[], sourceKey: string | undefined, where: string): string;
}

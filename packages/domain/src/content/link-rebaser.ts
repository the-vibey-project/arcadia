// A document imported from a repository links to its neighbours by relative path
// ("CONFIGURATION.md", "../examples/"), which would 404 on the site. This resolves each
// relative Markdown link and image against the published URL of the file's own folder.
// Absolute URLs, same-page anchors and site paths are left alone, and so is anything in
// code: fenced blocks and inline code spans are copied as they are.
import type { LinkBases, LinkRebaserInterface } from './interfaces/link-rebaser.interface';
import type { Section, SourceDocument } from './interfaces/segmentation.interface';

const FENCE = /^\s*(`{3,}|~{3,})/;
const INLINE_CODE = /(`+)[\s\S]*?\1/g;
const LINK = /(!?\[[^\]]*\]\()([^)\s]+)([^)]*\))/g;
const NOT_RELATIVE = /^(?:[a-z][a-z0-9+.-]*:|#|\/)/i;

export class LinkRebaser implements LinkRebaserInterface {
  rebase(document: SourceDocument, bases: LinkBases): SourceDocument {
    return {
      ...document,
      sections: document.sections.map((s) => this.#section(s, bases)),
    };
  }

  #section(section: Section, bases: LinkBases): Section {
    const base =
      (section.sourceKey === undefined ? undefined : bases.byKey?.[section.sourceKey]) ??
      bases.base;
    return { ...section, body: LinkRebaser.#body(section.body, base) };
  }

  static #body(markdown: string, base: string): string {
    let fence: string | undefined;
    return markdown
      .split('\n')
      .map((line) => {
        const marker = FENCE.exec(line)?.[1];
        if (fence !== undefined) {
          if (marker?.startsWith(fence)) fence = undefined;
          return line;
        }
        if (marker !== undefined) {
          fence = marker;
          return line;
        }
        return LinkRebaser.#outsideCode(line, base);
      })
      .join('\n');
  }

  /**
   * Rebases the links of one line, except one that starts inside an inline code span. Link
   * text may hold code itself ("[`SKILL.md`](SKILL.md)"), so the line is matched whole.
   */
  static #outsideCode(line: string, base: string): string {
    const spans = [...line.matchAll(INLINE_CODE)].map(
      (m) => [m.index, m.index + m[0].length] as const,
    );
    const inCode = (at: number) => spans.some(([from, to]) => at >= from && at < to);
    return line.replace(LINK, (whole, open: string, target: string, close: string, at: number) =>
      NOT_RELATIVE.test(target) || inCode(at)
        ? whole
        : `${open}${new URL(target, base).href}${close}`,
    );
  }
}

// Build-time Markdown for lessons. Two rules on top of marked's defaults:
//
// - Raw HTML written into a manuscript is escaped, not passed through. The lesson HTML is
//   injected with dangerouslySetInnerHTML, so only markup marked itself produces survives.
// - A fence whose info string ends in "run" (```python run) becomes a runnable block: the
//   HTML keeps a placeholder and the code travels beside it, so the player can mount an
//   editor there without parsing HTML in the browser.
// - The manuscripts mark a pull-out sentence as [CALLOUT] ... [/CALLOUT] on their own lines.
//   That becomes an <aside class="callout">, with ordinary Markdown inside. An opening marker
//   with no closing one is left as text, so a typo shows up instead of swallowing the lesson.
// - For a book that sets `math: true`, TeX between dollars ($x$ inline, $$x$$ as a block)
//   becomes MathML, which browsers draw natively: no script, no fonts, nothing in the Worker.
//   Pandoc's rules decide what is math (no space inside either dollar, no digit after the
//   closing one; and here, no backtick inside, so code spans keep their dollars), and only
//   books that opt in use them, so "$12 or $99" stays prose. Bad TeX
//   fails the build with the formula, rather than shipping a red error to readers.
// - A figure, as the importer writes one from a paper's TeX (an SVG image titled "Figure N",
//   then a paragraph opening "**Figure N.**"), becomes a <figure> with its caption, the image
//   linking to the full-size drawing.
import { Marked, type TokenizerAndRendererExtension, type Tokens } from 'marked';
import temml from 'temml';
import type { Runner } from '../lib/catalog-types';

export const escapeHtml = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const RUNNABLE = /^(js|javascript|py|python)\s+run$/;

const CALLOUT_BLOCK = /^\[CALLOUT\][ \t]*\n+([\s\S]*?)\n*\[\/CALLOUT\][ \t]*(?:\n+|$)/;

const callout: TokenizerAndRendererExtension = {
  name: 'callout',
  level: 'block',
  start: (src) => src.match(/^\[CALLOUT\]/m)?.index,
  tokenizer(src) {
    const match = CALLOUT_BLOCK.exec(src);
    if (!match) return undefined;
    const token: Tokens.Generic = { type: 'callout', raw: match[0], tokens: [] };
    this.lexer.blockTokens(match[1] ?? '', token.tokens);
    return token;
  },
  renderer(token) {
    return `<aside class="callout">${this.parser.parse(token.tokens ?? [])}</aside>\n`;
  },
};

const FIGURE_BLOCK =
  /^!\[([^\]\n]*)\]\(([\w./-]+\.svg) "(Figure \d+)"\)[ \t]*\n\n\*\*\3\.\*\*[ \t]*([^\n]*)(?:\n+|$)/;

const figure: TokenizerAndRendererExtension = {
  name: 'figure',
  level: 'block',
  start: (src) => src.match(/^!\[/m)?.index,
  tokenizer(src) {
    const match = FIGURE_BLOCK.exec(src);
    if (!match) return undefined;
    const [raw, alt = '', file = '', label = '', caption = ''] = match;
    const token: Tokens.Generic = { type: 'figure', raw, alt, file, label, tokens: [] };
    this.lexer.inline(caption, token.tokens);
    return token;
  },
  renderer(token) {
    const file = escapeHtml(String(token.file));
    const img = `<img src="${file}" alt="${escapeHtml(String(token.alt))}" loading="lazy" decoding="async">`;
    const caption = `<strong>${escapeHtml(String(token.label))}.</strong> ${this.parser.parseInline(token.tokens ?? [])}`;
    return `<figure class="lesson-figure"><a href="${file}">${img}</a><figcaption>${caption}</figcaption></figure>\n`;
  },
};

const toMathMl = (tex: string, displayMode: boolean) => {
  try {
    return temml.renderToString(tex, { displayMode, throwOnError: true });
  } catch (error) {
    throw new Error(`bad TeX in a lesson: ${tex}`, { cause: error });
  }
};

const MATH_BLOCK = /^\$\$([\s\S]+?)\$\$[ \t]*(?:\n+|$)/;
const MATH_INLINE = /^\$(?!\s)((?:\\.|[^\\$\n`])+?)(?<!\s)\$(?!\d)/;

// A code span or an inline formula, whichever starts first: code spans pass through whole.
// The formula half is MATH_INLINE without its anchor; keep the two in step.
const CODE_OR_MATH = /(`+)[^`]*?\1|\$(?!\s)((?:\\.|[^\\$\n`])+?)(?<!\s)\$(?!\d)/g;
const ENTITY: Record<string, string> = { '&lt;': '<', '&gt;': '>', '&amp;': '&', '&quot;': '"' };

/** Inline TeX as plain text (the characters of its MathML), for slides and summaries. */
export const inlineMathToText = (markdown: string) =>
  markdown.replace(CODE_OR_MATH, (whole, fence: string | undefined, tex: string | undefined) =>
    fence !== undefined || tex === undefined
      ? whole
      : toMathMl(tex, false)
          .replace(/<[^>]+>/g, '')
          .replace(/&(?:lt|gt|amp|quot);/g, (e) => ENTITY[e] ?? e),
  );

const mathBlock: TokenizerAndRendererExtension = {
  name: 'mathBlock',
  level: 'block',
  start: (src) => src.match(/^\$\$/m)?.index,
  tokenizer(src) {
    const match = MATH_BLOCK.exec(src);
    return match ? { type: 'mathBlock', raw: match[0], text: (match[1] ?? '').trim() } : undefined;
  },
  renderer: (token) => `${toMathMl(String(token.text), true)}\n`,
};

const mathInline: TokenizerAndRendererExtension = {
  name: 'mathInline',
  level: 'inline',
  start: (src) => src.indexOf('$'),
  tokenizer(src) {
    const match = MATH_INLINE.exec(src);
    return match ? { type: 'mathInline', raw: match[0], text: match[1] ?? '' } : undefined;
  },
  renderer: (token) => toMathMl(String(token.text), false),
};

export async function compileLesson(
  body: string,
  options: { readonly math?: boolean } = {},
): Promise<{ html: string; runners: Runner[] }> {
  const runners: Runner[] = [];
  const marked = new Marked({
    extensions: options.math ? [callout, figure, mathBlock, mathInline] : [callout, figure],
    renderer: {
      html: ({ text }) => escapeHtml(text),
      code: ({ text, lang }) => {
        const match = RUNNABLE.exec(lang ?? '');
        if (!match) return false;
        runners.push({
          language: match[1]?.startsWith('p') ? 'python' : 'javascript',
          code: text,
        });
        return `<div data-runner="${String(runners.length - 1)}"></div>\n`;
      },
    },
  });
  return { html: await marked.parse(body), runners };
}

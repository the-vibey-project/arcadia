// Turns the ```latex fences of a paper written for both the web and a TeX build into
// Markdown a lesson can show:
//
// - a figure becomes an image (rendered elsewhere from the TeX this returns) and a caption;
// - a theorem, invariant, proof or "plain words" box becomes a callout, its math kept as TeX;
// - a table becomes a Markdown table and a caption; `equation` becomes `$$`, `verbatim` code.
//
// Figures are numbered across the whole source, as its hand-written "Fig. N" links count
// them, so this runs before a course drops any sections. A link to `#fig:<label>` points at
// the figure's file, which works from any lesson. A fence holding anything else stays code.
import type {
  LatexFenceOptions,
  LatexFencesInterface,
  LatexFencesResult,
  LatexFigure,
} from './interfaces/latex-fences.interface';
import type { SourceDocument } from './interfaces/segmentation.interface';

interface Environment {
  readonly name: string;
  readonly option: string | undefined;
  readonly body: string;
}

interface Counters {
  figure: number;
  table: number;
}

const FENCE = /^ {0,3}(`{3,}|~{3,})(.*)$/;

/** Statement environments, by the word a reader sees. */
const STATEMENTS: ReadonlyMap<string, string> = new Map([
  ['invariant', 'Invariant'],
  ['theorem', 'Theorem'],
  ['lemma', 'Lemma'],
  ['proposition', 'Proposition'],
  ['corollary', 'Corollary'],
  ['definition', 'Definition'],
]);

/** Commands that wrap their argument in Markdown, and the marker they use. */
const WRAPS: ReadonlyMap<string, string> = new Map([
  ['textbf', '**'],
  ['emph', '*'],
  ['textit', '*'],
  ['texttt', '`'],
]);

/** Layout commands with no meaning on a web page. */
const DROPPED = new Set([
  'centering',
  'small',
  'footnotesize',
  'scriptsize',
  'hline',
  'toprule',
  'midrule',
  'bottomrule',
]);

/** Escaped characters, as Markdown text. `\_` stays escaped so it never starts emphasis. */
const SYMBOLS: ReadonlyMap<string, string> = new Map([
  ['\\', ' '],
  [' ', ' '],
  ['%', '%'],
  ['&', '&'],
  ['#', '#'],
  ['_', '\\_'],
  [',', '\u202f'],
  ['{', '{'],
  ['}', '}'],
]);

/** TeX's typographic ligatures, longest first. */
const LIGATURES: ReadonlyMap<string, string> = new Map([
  ['---', '—'],
  ['--', '–'],
  ['``', '“'],
  ["''", '”'],
]);

/** Typewriter text: TeX's escapes become the characters themselves. */
const CODE_ESCAPES = /\\([_%#&{}$])/g;

export class LatexFences implements LatexFencesInterface {
  apply(document: SourceDocument, options: LatexFenceOptions): LatexFencesResult {
    const counters: Counters = { figure: 0, table: 0 };
    const figures: LatexFigure[] = [];
    const converted = document.sections.map((section) => ({
      ...section,
      body: LatexFences.#eachFence(section.body, (info, inner) =>
        info === 'latex' ? this.#convert(inner, options, counters, figures) : undefined,
      ),
    }));
    const keys = new Set(figures.map((f) => f.key));
    const sections = converted.map((section) => ({
      ...section,
      body: LatexFences.#outsideFences(section.body, (line) =>
        line.replace(/\]\(#fig:([^)\s]+)\)/g, (link, label: string) => {
          const key = LatexFences.#key(label);
          return keys.has(key) ? `](${options.figureBase}${key}.svg)` : link;
        }),
      ),
    }));
    return { document: { ...document, sections }, figures };
  }

  referenced(document: SourceDocument, figures: readonly LatexFigure[]): LatexFigure[] {
    return figures.filter((f) => document.sections.some((s) => s.body.includes(f.src)));
  }

  #convert(
    tex: string,
    options: LatexFenceOptions,
    counters: Counters,
    figures: LatexFigure[],
  ): string | undefined {
    const environments = LatexFences.#environments(tex);
    const [first] = environments ?? [];
    if (environments === undefined || first === undefined) return undefined;
    const single = environments.length === 1;
    if (single && /^figure\*?$/.test(first.name)) {
      return this.#figure(first.body, options, counters, figures);
    }
    if (single && /^table\*?$/.test(first.name)) return LatexFences.#table(first.body, counters);
    if (single && first.name === 'equation') return `$$\n${first.body.trim()}\n$$`;
    if (single && first.name === 'verbatim') return `\`\`\`\n${first.body.trim()}\n\`\`\``;
    if (environments.every((e) => e.name === 'plainwords')) {
      return environments
        .map((e) => LatexFences.#callout([LatexFences.#plainWords(e)]))
        .join('\n\n');
    }
    if (environments.every((e) => STATEMENTS.has(e.name) || e.name === 'proof')) {
      return LatexFences.#callout(environments.map((e) => LatexFences.#statement(e)));
    }
    return undefined;
  }

  #figure(
    body: string,
    options: LatexFenceOptions,
    counters: Counters,
    figures: LatexFigure[],
  ): string {
    counters.figure += 1;
    const number = counters.figure;
    if (options.preamble === undefined) {
      throw new RangeError(`latex: figure ${String(number)} needs a preamble to be drawn`);
    }
    const label = /\\label\{fig:([^}]+)\}/.exec(body)?.[1];
    const key = label === undefined ? `figure-${String(number)}` : LatexFences.#key(label);
    const caption = LatexFences.#command(body, 'caption');
    const picture = LatexFences.#withoutCommand(body, 'caption')
      .replace(/\\label\{[^}]*\}/g, '')
      .replace(/\\centering\b/g, '')
      .trim();
    const src = `${options.figureBase}${key}.svg`;
    figures.push({
      key,
      number,
      src,
      document: [
        '\\documentclass[border=8pt]{standalone}',
        options.preamble.trim(),
        '\\begin{document}',
        picture,
        '\\end{document}',
        '',
      ].join('\n'),
    });
    const text =
      caption === undefined ? '' : LatexFences.#inline(caption).replace(/\s+/g, ' ').trim();
    const alt = LatexFences.#alt(text) || `Figure ${String(number)}`;
    const image = `![${alt}](${src} "Figure ${String(number)}")`;
    return `${image}\n\n**Figure ${String(number)}.**${text ? ` ${text}` : ''}`;
  }

  static #table(body: string, counters: Counters): string | undefined {
    const tabular = /\\begin\{tabular\}/.exec(body);
    const end = body.indexOf('\\end{tabular}');
    if (tabular === null || end < 0) return undefined;
    // Skip the column spec, a braced group right after \begin{tabular}.
    const spec = LatexFences.#group(body, tabular.index + tabular[0].length);
    const start = spec === undefined ? tabular.index + tabular[0].length : spec.end;
    const rows = body
      .slice(start, end)
      .split('\\\\')
      // A row break may carry extra space, `\\[2pt]`: that belongs to no cell.
      .map((row) => row.replace(/^\[[^\]]*\]/, '').trim())
      .filter((row) => LatexFences.#inline(row).trim() !== '')
      .map((row) =>
        row
          .split(/(?<!\\)&/)
          .map((cell) =>
            LatexFences.#inline(cell).replace(/\s+/g, ' ').trim().replace(/\|/g, '\\|'),
          ),
      );
    const [header, ...rest] = rows;
    if (header === undefined) return undefined;
    counters.table += 1;
    const width = header.length;
    const line = (cells: readonly string[]) =>
      `| ${Array.from({ length: width }, (_, i) => cells[i] ?? '').join(' | ')} |`;
    const table = [line(header), line(header.map(() => '---')), ...rest.map(line)].join('\n');
    const caption = LatexFences.#command(body, 'caption');
    const text =
      caption === undefined ? '' : ` ${LatexFences.#inline(caption).replace(/\s+/g, ' ').trim()}`;
    return `${table}\n\n**Table ${String(counters.table)}.**${text}`;
  }

  static #statement(environment: Environment): string {
    const proof = environment.name === 'proof';
    const word = proof ? 'Proof' : (STATEMENTS.get(environment.name) as string);
    const option =
      environment.option === undefined ? undefined : LatexFences.#inline(environment.option).trim();
    const title = proof
      ? `*${option ?? word}.*`
      : `**${word}${option === undefined ? '' : ` (${option})`}.**`;
    return `${title} ${LatexFences.#paragraphs(environment.body)}${proof ? ' ∎' : ''}`;
  }

  static #plainWords(environment: Environment): string {
    const title =
      environment.option === undefined
        ? 'In plain words'
        : LatexFences.#inline(environment.option).trim();
    return `**${title}.** ${LatexFences.#paragraphs(environment.body)}`;
  }

  static #callout(parts: readonly string[]): string {
    return `[CALLOUT]\n${parts.join('\n\n')}\n[/CALLOUT]`;
  }

  /** Prose from TeX: lines trimmed (no stray indented code blocks), paragraphs kept. */
  static #paragraphs(tex: string): string {
    return LatexFences.#inline(tex)
      .split('\n')
      .map((line) => line.trim())
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  /** The caption's first sentence, as plain text for an image's alt. */
  static #alt(text: string): string {
    const sentence = /^.*?[.!?](?=\s|$)/.exec(text)?.[0] ?? text;
    return sentence
      .replace(/[*`$]/g, '')
      .replace(/\\_/g, '_')
      .replace(/\[/g, '(')
      .replace(/\]/g, ')');
  }

  /** Inline TeX as Markdown. Math between dollars passes through untouched. */
  static #inline(tex: string): string {
    let out = '';
    let i = 0;
    while (i < tex.length) {
      const rest = tex.slice(i);
      if (rest.startsWith('$')) {
        const span = /^(\$\$?)(?:\\.|[^\\$])*\1/.exec(rest)?.[0] ?? '$';
        out += span;
        i += span.length;
        continue;
      }
      const command = /^\\([a-zA-Z]+)\s*/.exec(rest);
      if (command !== null) {
        const name = command[1] as string;
        const marker = WRAPS.get(name);
        const group =
          marker === undefined ? undefined : LatexFences.#group(tex, i + command[0].length);
        if (marker !== undefined && group !== undefined) {
          out +=
            marker === '`'
              ? `\`${group.content.replace(CODE_ESCAPES, '$1')}\``
              : `${marker}${LatexFences.#inline(group.content)}${marker}`;
          i = group.end;
        } else if (DROPPED.has(name)) {
          i += command[0].length;
        } else {
          // Anything else passes through whole, argument and all, for a reviewer to see.
          const raw = LatexFences.#group(tex, i + command[0].length);
          out += raw === undefined ? command[0] : `\\${name}{${raw.content}}`;
          i = raw === undefined ? i + command[0].length : raw.end;
        }
        continue;
      }
      const symbol = /^\\([\s\S])/.exec(rest)?.[1];
      if (symbol !== undefined) {
        out += SYMBOLS.get(symbol) ?? `\\${symbol}`;
        i += 2;
        continue;
      }
      const ligature = [...LIGATURES].find(([tex]) => rest.startsWith(tex));
      if (ligature !== undefined) {
        out += ligature[1];
        i += ligature[0].length;
        continue;
      }
      const char = rest.charAt(0);
      if (char === '%') {
        // A TeX comment runs to the end of its line.
        const newline = rest.indexOf('\n');
        i += newline < 0 ? rest.length : newline;
        continue;
      }
      if (char !== '{' && char !== '}') out += char === '~' ? '\u00a0' : char;
      i += 1;
    }
    return out;
  }

  /** The top-level environments of a fence, or undefined when it holds anything else. */
  static #environments(tex: string): Environment[] | undefined {
    const environments: Environment[] = [];
    let rest = tex.replace(/^\s*%.*$/gm, '');
    while (rest.trim() !== '') {
      const begin = /^\s*\\begin\{([a-zA-Z]+\*?)\}/.exec(rest);
      if (begin === null) return undefined;
      const name = begin[1] as string;
      const option = /^\[([^\]]*)\]/.exec(rest.slice(begin[0].length));
      const opened = begin[0].length + (option?.[0].length ?? 0);
      const close = LatexFences.#matchingEnd(rest, name, opened);
      if (close === undefined) return undefined;
      environments.push({ name, option: option?.[1], body: rest.slice(opened, close) });
      rest = rest.slice(close + `\\end{${name}}`.length);
    }
    return environments;
  }

  /** Where `\end{name}` closes the environment opened just before `from`. */
  static #matchingEnd(tex: string, name: string, from: number): number | undefined {
    const begin = `\\begin{${name}}`;
    const end = `\\end{${name}}`;
    let depth = 1;
    let at = from;
    for (;;) {
      const closing = tex.indexOf(end, at);
      if (closing < 0) return undefined;
      const opening = tex.indexOf(begin, at);
      if (opening >= 0 && opening < closing) {
        depth += 1;
        at = opening + begin.length;
        continue;
      }
      depth -= 1;
      if (depth === 0) return closing;
      at = closing + end.length;
    }
  }

  /** A braced group starting at `from` (after any spaces): its content and where it ends. */
  static #group(tex: string, from: number): { content: string; end: number } | undefined {
    let i = from;
    while (tex.charAt(i) === ' ' || tex.charAt(i) === '\n') i += 1;
    if (tex.charAt(i) !== '{') return undefined;
    let depth = 0;
    for (let j = i; j < tex.length; j += 1) {
      const char = tex.charAt(j);
      if (char === '\\') {
        j += 1;
      } else if (char === '{') {
        depth += 1;
      } else if (char === '}') {
        depth -= 1;
        if (depth === 0) return { content: tex.slice(i + 1, j), end: j + 1 };
      }
    }
    return undefined;
  }

  /** The argument of the first `\name{…}`. */
  static #command(tex: string, name: string): string | undefined {
    const at = tex.indexOf(`\\${name}{`);
    return at < 0 ? undefined : LatexFences.#group(tex, at + name.length + 1)?.content;
  }

  /** The TeX with the first `\name{…}` (argument included) taken out. */
  static #withoutCommand(tex: string, name: string): string {
    const at = tex.indexOf(`\\${name}{`);
    const group = at < 0 ? undefined : LatexFences.#group(tex, at + name.length + 1);
    return group === undefined ? tex : tex.slice(0, at) + tex.slice(group.end);
  }

  /** A label as a file name: letters, digits and dashes. */
  static #key(label: string): string {
    return label.replace(/[^a-zA-Z0-9-]+/g, '-');
  }

  /**
   * Rebuilds a body fence by fence. `convert` gets each fence's info string and content and
   * returns Markdown to put in its place, or undefined to keep the fence as it was.
   */
  static #eachFence(
    body: string,
    convert: (info: string, inner: string) => string | undefined,
  ): string {
    const lines = body.split('\n');
    const out: string[] = [];
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i] as string;
      const open = FENCE.exec(line);
      if (open === null) {
        out.push(line);
        continue;
      }
      const end = LatexFences.#fenceEnd(lines, i, open[1] as string);
      const replacement = convert((open[2] as string).trim(), lines.slice(i + 1, end).join('\n'));
      if (replacement === undefined) out.push(...lines.slice(i, end + 1));
      else out.push(replacement);
      i = end;
    }
    return out.join('\n');
  }

  /** Applies `edit` to every line outside a fence. */
  static #outsideFences(body: string, edit: (line: string) => string): string {
    const lines = body.split('\n');
    for (let i = 0; i < lines.length; i += 1) {
      const open = FENCE.exec(lines[i] as string);
      if (open === null) lines[i] = edit(lines[i] as string);
      else i = LatexFences.#fenceEnd(lines, i, open[1] as string);
    }
    return lines.join('\n');
  }

  /**
   * The closing line of the fence opened at `at`: the same character, at least as long. An
   * unclosed fence runs to the end of the body, as in CommonMark.
   */
  static #fenceEnd(lines: readonly string[], at: number, fence: string): number {
    const char = fence.charAt(0);
    for (let j = at + 1; j < lines.length; j += 1) {
      const trimmed = (lines[j] as string).trim();
      if (trimmed.length >= fence.length && trimmed === char.repeat(trimmed.length)) return j;
    }
    return lines.length;
  }
}

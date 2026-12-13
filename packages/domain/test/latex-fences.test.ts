import { describe, expect, it } from 'vitest';
import { LatexFences } from '../src/content/latex-fences';
import type { LatexFenceOptions } from '../src/content/interfaces/latex-fences.interface';

const options: LatexFenceOptions = { figureBase: '../../figures/', preamble: '\\usepackage{tikz}' };
const doc = (...bodies: string[]) => ({
  bookSlug: 'b',
  sections: bodies.map((body, i) => ({ heading: `S${String(i)}`, depth: 1, body })),
});
const fence = (tex: string, info = 'latex') => `\`\`\`${info}\n${tex}\n\`\`\``;
const run = (body: string, opts: LatexFenceOptions = options) => {
  const result = new LatexFences().apply(doc(body), opts);
  return { body: result.document.sections[0]?.body, figures: result.figures };
};
/** The Markdown a fence of inline TeX becomes, read through a plain-words box. */
const inline = (tex: string) =>
  run(fence(`\\begin{plainwords}\n${tex}\n\\end{plainwords}`))
    .body?.replace('[CALLOUT]\n**In plain words.** ', '')
    .replace('\n[/CALLOUT]', '');

const figure = [
  '\\begin{figure*}[!t]',
  '\\centering',
  '\\begin{tikzpicture}',
  '\\node {$\\rho$};',
  '\\end{tikzpicture}',
  '\\caption{Append [before] act. The \\emph{ledger} holds $\\rho$.}',
  '\\label{fig:ledger_handoff}',
  '\\end{figure*}',
].join('\n');

describe('LatexFences: figures', () => {
  it('turns a figure into an image and caption, with its standalone TeX to render', () => {
    const { body, figures } = run(`Before.\n\n${fence(figure)}\n\nAfter.`);
    expect(body).toBe(
      [
        'Before.',
        '',
        '![Append (before) act.](../../figures/ledger-handoff.svg "Figure 1")',
        '',
        '**Figure 1.** Append [before] act. The *ledger* holds $\\rho$.',
        '',
        'After.',
      ].join('\n'),
    );
    expect(figures).toEqual([
      {
        key: 'ledger-handoff',
        number: 1,
        src: '../../figures/ledger-handoff.svg',
        document: [
          '\\documentclass[border=8pt]{standalone}',
          '\\usepackage{tikz}',
          '\\begin{document}',
          '\\begin{tikzpicture}\n\\node {$\\rho$};\n\\end{tikzpicture}',
          '\\end{document}',
          '',
        ].join('\n'),
      },
    ]);
  });

  it('numbers figures across the whole source and names an unlabelled one by number', () => {
    const plain = '\\begin{figure}\n\\begin{tikzpicture}\\end{tikzpicture}\n\\end{figure}';
    const result = new LatexFences().apply(doc(fence(figure), fence(plain)), options);
    expect(result.figures.map((f) => `${String(f.number)} ${f.key}`)).toEqual([
      '1 ledger-handoff',
      '2 figure-2',
    ]);
    // No caption: the alt text and the caption line fall back to the number.
    expect(result.document.sections[1]?.body).toBe(
      '![Figure 2](../../figures/figure-2.svg "Figure 2")\n\n**Figure 2.**',
    );
  });

  it('points a #fig: link at the figure file, outside code only, and leaves unknown labels', () => {
    const body = [
      'See [Fig. 1](#fig:ledger_handoff) and [Fig. 9](#fig:missing).',
      fence('[Fig. 1](#fig:ledger_handoff)', 'markdown'),
      fence(figure),
    ].join('\n');
    expect(run(body).body?.split('\n').slice(0, 4)).toEqual([
      'See [Fig. 1](../../figures/ledger-handoff.svg) and [Fig. 9](#fig:missing).',
      '```markdown',
      '[Fig. 1](#fig:ledger_handoff)',
      '```',
    ]);
  });

  it('refuses to number a figure it cannot draw', () => {
    expect(() => run(fence(figure), { figureBase: 'f/' })).toThrow(
      'latex: figure 1 needs a preamble to be drawn',
    );
  });

  it('keeps the figures a cut document still shows or links to', () => {
    const fences = new LatexFences();
    const { figures } = fences.apply(doc(fence(figure)), options);
    const linked = doc('See [it](../../figures/ledger-handoff.svg).');
    expect(fences.referenced(linked, figures)).toHaveLength(1);
    expect(fences.referenced(doc('No figures here.'), figures)).toEqual([]);
  });
});

describe('LatexFences: a caption ending in a comment', () => {
  it('ends the caption at the comment', () => {
    const tex = '\\begin{figure}\n\\caption{Kept. % a note to the typesetter}\n\\end{figure}';
    expect(run(fence(tex)).body).toContain('**Figure 1.** Kept.');
  });
});

describe('LatexFences: statements and boxes', () => {
  it('puts a theorem and its proof in one callout', () => {
    const tex = [
      '% the bound',
      '\\begin{theorem}[Bounded repair]',
      '  At most $A\\,(1+k)$ repairs.',
      '\\end{theorem}',
      '\\begin{proof}[Proof sketch]',
      '  Heads advance only via repairs.',
      '\\end{proof}',
    ].join('\n');
    expect(run(fence(tex)).body).toBe(
      [
        '[CALLOUT]',
        '**Theorem (Bounded repair).** At most $A\\,(1+k)$ repairs.',
        '',
        '*Proof sketch.* Heads advance only via repairs. ∎',
        '[/CALLOUT]',
      ].join('\n'),
    );
  });

  it('titles a statement or proof with no name by its kind alone', () => {
    const tex = '\\begin{lemma}\nA.\n\\end{lemma}\n\\begin{proof}\nB.\n\\end{proof}';
    expect(run(fence(tex)).body).toBe('[CALLOUT]\n**Lemma.** A.\n\n*Proof.* B. ∎\n[/CALLOUT]');
  });

  it('closes a statement at its own end, past a nested one of the same kind', () => {
    const tex = '\\begin{theorem}\nOuter \\begin{theorem}inner\\end{theorem} done.\n\\end{theorem}';
    expect(run(fence(tex)).body).toContain(
      '**Theorem.** Outer \\begin{theorem}inner\\end{theorem} done.',
    );
  });

  it('makes each plain-words box its own callout, titled as the source titles it', () => {
    const tex = [
      '\\begin{plainwords}[The paper in plain words]',
      'One.',
      '',
      '',
      '',
      '    Two.',
      '\\end{plainwords}',
      '\\begin{plainwords}',
      'Three.',
      '\\end{plainwords}',
    ].join('\n');
    expect(run(fence(tex)).body).toBe(
      [
        '[CALLOUT]',
        '**The paper in plain words.** One.',
        '',
        'Two.',
        '[/CALLOUT]',
        '',
        '[CALLOUT]',
        '**In plain words.** Three.',
        '[/CALLOUT]',
      ].join('\n'),
    );
  });
});

describe('LatexFences: tables, equations and verbatim', () => {
  it('turns a tabular into a Markdown table with its caption', () => {
    const tex = [
      '\\begin{table}[t]',
      '\\centering\\small',
      '\\begin{tabular}{@{}p{1in}rr@{}}',
      '\\hline',
      '\\textbf{Surface} & \\textbf{A} & \\textbf{B}\\\\',
      'Turns (a|b) & 0.1 & 0.2\\\\[2pt]',
      'Only one\\\\',
      '\\end{tabular}',
      '\\caption{Dispatch \\& more.}',
      '\\end{table}',
    ].join('\n');
    expect(run(fence(tex)).body).toBe(
      [
        '| **Surface** | **A** | **B** |',
        '| --- | --- | --- |',
        '| Turns (a\\|b) | 0.1 | 0.2 |',
        '| Only one |  |  |',
        '',
        '**Table 1.** Dispatch & more.',
      ].join('\n'),
    );
  });

  it('reads a tabular with no column spec, and a table with no caption', () => {
    const tex = '\\begin{table*}\n\\begin{tabular} a & b \\\\ \\end{tabular}\n\\end{table*}';
    expect(run(fence(tex)).body).toBe('| a | b |\n| --- | --- |\n\n**Table 1.**');
  });

  it('leaves a table it cannot read as code', () => {
    const noTabular = fence('\\begin{table}\n\\includegraphics{x}\n\\end{table}');
    const empty = fence(
      '\\begin{table}\n\\begin{tabular}{l}\n\\hline\n\\end{tabular}\n\\end{table}',
    );
    expect(run(noTabular).body).toBe(noTabular);
    expect(run(empty).body).toBe(empty);
  });

  it('turns an equation into display math and verbatim into a code block', () => {
    expect(run(fence('\\begin{equation}\n  D = U + F,\n\\end{equation}')).body).toBe(
      '$$\nD = U + F,\n$$',
    );
    expect(run(fence('\\begin{verbatim}SELECT 1\\end{verbatim}')).body).toBe('```\nSELECT 1\n```');
  });
});

describe('LatexFences: what stays code', () => {
  it.each([
    ['another language', fence('\\begin{theorem}x\\end{theorem}', 'tex')],
    ['text outside an environment', fence('Some text.\n\\begin{theorem}x\\end{theorem}')],
    ['an environment it does not know', fence('\\begin{tikzpicture}\\end{tikzpicture}')],
    ['a figure beside a statement', fence(`${figure}\n\\begin{theorem}x\\end{theorem}`)],
    ['an environment never closed', fence('\\begin{theorem}x')],
    ['nothing at all', fence('% only a comment')],
  ])('keeps %s as it was', (_name, body) => {
    expect(run(body).body).toBe(body);
  });

  it('reads tilde fences and longer closing fences, and runs an unclosed fence to the end', () => {
    const tilde = '~~~latex\n\\begin{equation}x\\end{equation}\n~~~~';
    expect(run(tilde).body).toBe('$$\nx\n$$');
    expect(run('```latex\n\\begin{equation}x\\end{equation}').body).toBe('$$\nx\n$$');
    const open = '```text\n[a](#fig:ledger_handoff)\n``';
    expect(run(open).body).toBe(open);
  });
});

describe('LatexFences: inline TeX', () => {
  it('writes emphasis, bold and typewriter text as Markdown', () => {
    expect(inline('\\textbf{bold \\emph{in}} \\textit{it} \\texttt{human\\_gate \\%}')).toBe(
      '**bold *in*** *it* `human_gate %`',
    );
  });

  it('turns escapes, ligatures and spacing into characters', () => {
    expect(inline("a\\_b \\% \\# \\& \\{x\\} 10\\,000 a~b ``q'' x--y x---y")).toBe(
      'a\\_b % # & {x} 10\u202f000 a\u00a0b “q” x–y x—y',
    );
    expect(inline('line\\\\next and\\ space')).toBe('line next and space');
  });

  it('keeps math, a lone dollar and unknown commands as they are', () => {
    expect(inline('$a_{1}$ and $$b$$ cost \\$5, a $ sign, \\cite{x} \\@ \\textbf x')).toBe(
      '$a_{1}$ and $$b$$ cost \\$5, a $ sign, \\cite{x} \\@ \\textbf x',
    );
  });

  it('drops comments, grouping braces and layout commands', () => {
    expect(inline('kept % dropped\n{grouped} \\small{} done %last')).toBe('kept\ngrouped  done');
  });

  it('reads a group that opens after a line break, with braces escaped inside', () => {
    expect(inline('\\textbf\n{a \\} b}')).toBe('**a } b**');
    // Unbalanced: the command is kept and the text after it read as text.
    expect(inline('\\textbf{open')).toBe('\\textbfopen');
  });
});

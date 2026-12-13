import type { SourceDocument } from './segmentation.interface';

/**
 * A ```latex fence that draws a figure, ready to render: its standalone TeX document (the
 * book's preamble around the figure's picture) and the path the lessons point at.
 */
export interface LatexFigure {
  /** The figure's `\label{fig:…}` without the prefix, or `figure-<n>`; names the file. */
  readonly key: string;
  /** Its number in the whole source, counted as the source's own "Fig. N" links count. */
  readonly number: number;
  /** The image path written into the lessons: `figureBase`, the key, `.svg`. */
  readonly src: string;
  /** A complete `standalone` document: the same TeX always draws the same picture. */
  readonly document: string;
}

export interface LatexFenceOptions {
  /** Where a lesson finds a rendered figure, relative to the lesson file. */
  readonly figureBase: string;
  /** The TeX between `\documentclass` and `\begin{document}`; required once a figure is found. */
  readonly preamble?: string;
}

export interface LatexFencesResult {
  readonly document: SourceDocument;
  readonly figures: readonly LatexFigure[];
}

/**
 * A paper written for both the web and a TeX build keeps some blocks as ```latex fences:
 * figures, theorems, boxed summaries, tables. A reader would see them as code. This turns
 * each one it can follow into Markdown and leaves any other fence as it was.
 */
export interface LatexFencesInterface {
  /** Throws when a figure is found and no preamble was given. */
  apply(document: SourceDocument, options: LatexFenceOptions): LatexFencesResult;
  /** The figures a document (cut to a course) still shows or links to. */
  referenced(document: SourceDocument, figures: readonly LatexFigure[]): LatexFigure[];
}

import { SegmentationPolicy } from '../content/segmentation-policy';

const FENCE = /^\s*(```|~~~)/;

/**
 * Cuts Markdown down to at most `maxWords` prose words from the start, on a word
 * boundary. It only ever cuts on a prose line, so a code block is kept whole or not
 * reached at all, and the excerpt always renders.
 */
export class ExcerptCutter {
  cut(markdown: string, maxWords: number): string {
    if (SegmentationPolicy.countWords(markdown) <= maxWords) return markdown;
    const out: string[] = [];
    let remaining = maxWords;
    let openFence: string | null = null;
    for (const line of markdown.split('\n')) {
      const fence = FENCE.exec(line);
      if (fence) {
        openFence = openFence === null ? (fence[1] as string) : null;
        out.push(line);
        continue;
      }
      if (openFence !== null) {
        out.push(line);
        continue;
      }
      const tokens = line.split(/\s+/).filter(Boolean);
      if (tokens.length >= remaining) {
        out.push(tokens.slice(0, remaining).join(' ') + ' …');
        break;
      }
      remaining -= tokens.length;
      out.push(line);
    }
    return out.join('\n').trimEnd();
  }
}

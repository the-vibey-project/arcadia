// Which key presses the daily review takes: space or Enter reveals the answer, 1 to 4 rate it.
// A held key (auto-repeat), a shortcut with a modifier, or a press on a focused link, button or
// field is left to the page, so keyboard users can still use everything else on it.
export interface KeyLike {
  readonly key: string;
  readonly repeat: boolean;
  readonly metaKey: boolean;
  readonly ctrlKey: boolean;
  readonly altKey: boolean;
  readonly target: { closest(selector: string): unknown } | null;
}

const CONTROLS = 'a, button, input, textarea, select, summary, [role="button"]';

export function reviewKey(event: KeyLike, revealed: boolean): 'reveal' | 1 | 2 | 3 | 4 | null {
  if (event.repeat || event.metaKey || event.ctrlKey || event.altKey) return null;
  if (event.target?.closest(CONTROLS)) return null;
  if (!revealed) return event.key === ' ' || event.key === 'Enter' ? 'reveal' : null;
  return event.key === '1' || event.key === '2' || event.key === '3' || event.key === '4'
    ? (Number(event.key) as 1 | 2 | 3 | 4)
    : null;
}

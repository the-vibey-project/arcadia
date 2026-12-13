// The celebration's burst, loaded only when an achievement is earned: canvas-confetti never
// reaches a page's own bundle or the Worker.
import { CONFETTI_OPTIONS } from '../lib/achievement-seen';

export async function burst(): Promise<void> {
  const { default: confetti } = await import('canvas-confetti');
  await confetti({ ...CONFETTI_OPTIONS, origin: { ...CONFETTI_OPTIONS.origin } });
}

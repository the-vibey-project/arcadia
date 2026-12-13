// Draws a certificate on a canvas for download as a PNG. Loaded only when the learner asks for
// the image (import() on the button), so none of this is in the page's own bundle.
import type { PublicCertificate } from '@arcadia/application';
import { SITE } from '../lib/site';

export const CERTIFICATE_WIDTH = 1600;
export const CERTIFICATE_HEIGHT = 1130;

export function drawCertificate(
  canvas: HTMLCanvasElement,
  c: PublicCertificate,
  origin: string,
): void {
  canvas.width = CERTIFICATE_WIDTH;
  canvas.height = CERTIFICATE_HEIGHT;
  const g = canvas.getContext('2d');
  if (!g) return;
  const mid = CERTIFICATE_WIDTH / 2;
  g.fillStyle = '#fbf8f1';
  g.fillRect(0, 0, CERTIFICATE_WIDTH, CERTIFICATE_HEIGHT);
  g.strokeStyle = '#1f3a5f';
  g.lineWidth = 6;
  g.strokeRect(50, 50, CERTIFICATE_WIDTH - 100, CERTIFICATE_HEIGHT - 100);
  g.lineWidth = 1.5;
  g.strokeRect(72, 72, CERTIFICATE_WIDTH - 144, CERTIFICATE_HEIGHT - 144);
  g.textAlign = 'center';
  g.fillStyle = '#1f3a5f';
  g.font = '500 34px Georgia, serif';
  g.fillText(SITE.wordmark.join(''), mid, 190);
  g.font = '400 30px Georgia, serif';
  g.fillText('This certifies that', mid, 330);
  g.fillStyle = '#111';
  g.font = '600 76px Georgia, serif';
  g.fillText(c.name, mid, 440, CERTIFICATE_WIDTH - 260);
  g.fillStyle = '#1f3a5f';
  g.font = '400 30px Georgia, serif';
  g.fillText('completed the course', mid, 530);
  g.fillStyle = '#111';
  g.font = 'italic 600 54px Georgia, serif';
  g.fillText(c.title, mid, 620, CERTIFICATE_WIDTH - 260);
  g.font = '400 30px Georgia, serif';
  const credits = c.credits === null ? '' : `${String(c.credits)} credits · `;
  g.fillText(
    `${credits}${String(c.hours)} hours · grade ${c.letter} (${String(c.percent)}%)`,
    mid,
    720,
  );
  g.fillText(new Date(c.issuedAt).toLocaleDateString('en-GB', { dateStyle: 'long' }), mid, 780);
  g.fillStyle = '#555';
  g.font = '400 24px Georgia, serif';
  g.fillText(`Verify at ${origin}/verify/${c.id}`, mid, 960);
}

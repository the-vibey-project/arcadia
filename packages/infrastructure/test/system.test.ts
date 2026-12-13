import { describe, expect, it } from 'vitest';
import { NodeCommandRunner } from '../src/system/node-command-runner';
import { SystemClock } from '../src/system/system-clock';

describe('NodeCommandRunner', () => {
  it('returns stdout and passes arguments without a shell', async () => {
    const out = await new NodeCommandRunner().run(process.execPath, [
      '-e',
      'process.stdout.write(process.argv[1])',
      'a; echo not-a-shell',
    ]);
    expect(out).toBe('a; echo not-a-shell');
  });
});

describe('SystemClock', () => {
  it('gives the UTC calendar day', () => {
    expect(new SystemClock(() => new Date('2026-12-09T23:30:00-05:00')).today()).toBe('2026-12-10');
    expect(new SystemClock().today()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('gives the moment as a UTC instant', () => {
    expect(new SystemClock(() => new Date('2026-12-09T23:30:00-05:00')).now()).toBe(
      '2026-12-10T04:30:00.000Z',
    );
  });
});

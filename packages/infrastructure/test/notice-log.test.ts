import { describe, expect, it } from 'vitest';
import { instant } from '@arcadia/domain';
import { D1NoticeLog } from '../src/edge';
import { SqliteD1 } from './sqlite-d1';

describe('D1NoticeLog', () => {
  it('remembers when each kind of notice last went out', async () => {
    const log = new D1NoticeLog(new SqliteD1());
    expect(await log.lastSent('usage:requests')).toBeNull();
    await log.recordSent('usage:requests', instant('2026-12-12T08:00:00.000Z'));
    await log.recordSent('usage:requests', instant('2026-12-12T20:00:00.000Z'));
    expect(await log.lastSent('usage:requests')).toBe('2026-12-12T20:00:00.000Z');
    expect(await log.lastSent('other')).toBeNull();
  });
});

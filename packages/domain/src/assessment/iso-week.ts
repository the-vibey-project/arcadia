// ISO 8601 weeks: Monday first, and week 1 is the week holding the year's first Thursday. The
// weekly challenge is keyed by the week of the learner's own local day.
import type { IsoDate } from '../shared/iso-date';
import type { IsoWeekInterface } from './interfaces/assessment.interface';

const DAY_MS = 86_400_000;

export class IsoWeek implements IsoWeekInterface {
  of(day: IsoDate): string {
    const [y, m, d] = day.split('-').map(Number) as [number, number, number];
    const at = Date.UTC(y, m - 1, d);
    const weekday = (new Date(at).getUTCDay() + 6) % 7; // Monday 0 … Sunday 6
    const thursday = new Date(at + (3 - weekday) * DAY_MS);
    const year = thursday.getUTCFullYear();
    const week = Math.floor((thursday.getTime() - Date.UTC(year, 0, 1)) / DAY_MS / 7) + 1;
    return `${String(year)}-W${String(week).padStart(2, '0')}`;
  }
}

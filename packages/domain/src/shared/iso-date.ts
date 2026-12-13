/** A calendar date as `YYYY-MM-DD`. The domain never reads a clock; callers pass "today". */
export type IsoDate = string & { readonly __brand: 'IsoDate' };

const ISO_DATE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

export function isoDate(value: string): IsoDate {
  if (!ISO_DATE.test(value))
    throw new RangeError(`not an ISO date (YYYY-MM-DD): ${JSON.stringify(value)}`);
  return value as IsoDate;
}

/** Fixed-width ISO dates order correctly as strings. */
export const onOrAfter = (day: IsoDate, threshold: IsoDate): boolean => day >= threshold;

const DAY_MS = 86_400_000;

/** The calendar date `days` after `day` (negative: before), in the proleptic Gregorian calendar. */
export function addDays(day: IsoDate, days: number): IsoDate {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  return isoDate(new Date(Date.UTC(y, m - 1, d) + days * DAY_MS).toISOString().slice(0, 10));
}

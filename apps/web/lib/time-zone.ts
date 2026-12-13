/** The `timeZone` a browser sent with a request, unchecked; SetTimeZone decides if it is real. */
export function timeZoneIn(body: unknown): string | null {
  if (typeof body !== 'object' || body === null || !('timeZone' in body)) return null;
  const { timeZone } = body;
  return typeof timeZone === 'string' && timeZone !== '' ? timeZone : null;
}

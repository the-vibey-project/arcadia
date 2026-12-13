// The body of POST /api/practice/check: which lesson, which of its checks, which choice. The
// use case checks the lesson ID's shape and whether the check exists; this only refuses
// anything that is not the right kind of value.

export interface CheckAnswer {
  readonly lessonId: string;
  /** 0-based, in the order of the lesson's checks. */
  readonly index: number;
  /** 0-based, in the order of the check's choices. */
  readonly choice: number;
}

const place = (value: unknown): value is number =>
  Number.isSafeInteger(value) && Number(value) >= 0;

/** `{ lessonId, index, choice }`, or undefined when the body is anything else. */
export function checkAnswerFrom(body: unknown): CheckAnswer | undefined {
  if (typeof body !== 'object' || body === null) return undefined;
  const { lessonId, index, choice } = body as Record<string, unknown>;
  if (typeof lessonId !== 'string' || !place(index) || !place(choice)) return undefined;
  return { lessonId, index, choice };
}

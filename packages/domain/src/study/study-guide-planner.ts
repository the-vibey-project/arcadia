// Turns a book's discussion guide into small-group sessions: what to read before each
// meeting (as course chapters), and an agenda for the meeting itself. The guide's own
// rule shapes the agenda: reaching the action step together matters more than finishing
// every question, so the action step's time is reserved first and discussion gets the rest.
// The guide's words are book text, so they travel only while the text may be published.
import type {
  AgendaStep,
  CourseChapterRef,
  GroupSession,
  GuideSessionSource,
  StudyGuideOptions,
  StudyGuidePlan,
  StudyGuidePlannerInterface,
} from './interfaces/study-guide.interface';

export const MEETING_MINUTES = 90;
const SETTLE = 10;
const RECAP = 10;
const ACTION_STEP = 15;
const CLOSE = 5;
const MIN_DISCUSSION = 15;

const RANGE = /^(\d+)\s*[-–]\s*(\d+)$/;

const UNITS = [
  'zero',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
  'eleven',
  'twelve',
  'thirteen',
  'fourteen',
  'fifteen',
  'sixteen',
  'seventeen',
  'eighteen',
  'nineteen',
];
const TENS = ['twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const WORD_NUMBER =
  /^(twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)(?:[-\s](one|two|three|four|five|six|seven|eight|nine))?$/;

/** "Three" → 3, "Twenty-One" → 21; anything else → undefined. Guides spell chapters out. */
const wordNumber = (word: string): number | undefined => {
  const lower = word.toLowerCase();
  const unit = UNITS.indexOf(lower);
  if (unit !== -1) return unit;
  const compound = WORD_NUMBER.exec(lower);
  if (!compound) return undefined;
  const tens = 20 + 10 * TENS.indexOf(compound[1] as string);
  return tens + (compound[2] === undefined ? 0 : UNITS.indexOf(compound[2]));
};

export class StudyGuidePlanner implements StudyGuidePlannerInterface {
  readonly #names: Readonly<Record<string, number>>;
  readonly #minutes: number;

  constructor(options: StudyGuideOptions = {}) {
    this.#names = options.names ?? {};
    this.#minutes = options.minutes ?? MEETING_MINUTES;
    const fixed = SETTLE + RECAP + ACTION_STEP + CLOSE;
    if (this.#minutes < fixed + MIN_DISCUSSION) {
      throw new RangeError(`a meeting needs at least ${String(fixed + MIN_DISCUSSION)} minutes`);
    }
  }

  plan(
    sources: readonly GuideSessionSource[],
    chapters: readonly CourseChapterRef[],
    textFull: boolean,
  ): StudyGuidePlan {
    const byIndex = new Map(chapters.map((c) => [c.index, c.id]));
    const unresolved: string[] = [];
    const sessions = sources.map((source, i): GroupSession => {
      const prepare: string[] = [];
      for (const ref of this.#references(source.chapters)) {
        const id = byIndex.get(ref.index ?? -1);
        if (id === undefined) unresolved.push(`session ${String(i + 1)}: ${ref.label}`);
        else if (!prepare.includes(id)) prepare.push(id);
      }
      return {
        number: i + 1,
        title: source.title,
        prepare,
        questionCount: source.questions.length,
        agenda: this.#agenda(),
        ...(textFull
          ? {
              text: {
                overview: source.overview,
                questions: source.questions,
                thisWeek: source.thisWeek,
                goDeeper: source.goDeeper,
              },
            }
          : {}),
      };
    });
    return { sessions, unresolved };
  }

  /**
   * "Chapters 29-33 and Epilogue" → 29, 30, 31, 32, 33 and the index named "Epilogue";
   * "Chapters One and Two" → 1 and 2.
   */
  #references(line: string): { label: string; index: number | undefined }[] {
    const body = line.replace(/^\s*chapters?\s*/i, '');
    const refs: { label: string; index: number | undefined }[] = [];
    for (const raw of body.split(/,|\band\b|&/i)) {
      const part = raw.trim();
      if (!part) continue;
      const range = RANGE.exec(part);
      if (range) {
        const [from, to] = [Number(range[1]), Number(range[2])];
        for (let n = Math.min(from, to); n <= Math.max(from, to); n++) {
          refs.push({ label: String(n), index: n });
        }
      } else if (/^\d+$/.test(part)) {
        refs.push({ label: part, index: Number(part) });
      } else if (wordNumber(part) !== undefined) {
        refs.push({ label: part, index: wordNumber(part) });
      } else {
        const named = Object.entries(this.#names).find(
          ([name]) => name.toLowerCase() === part.toLowerCase(),
        );
        refs.push({ label: part, index: named?.[1] });
      }
    }
    return refs;
  }

  #agenda(): AgendaStep[] {
    const discussion = this.#minutes - SETTLE - RECAP - ACTION_STEP - CLOSE;
    return [
      { label: 'Arrive and settle', minutes: SETTLE },
      { label: 'Recap the reading', minutes: RECAP },
      { label: 'Discussion', minutes: discussion },
      { label: "This week's action step", minutes: ACTION_STEP },
      { label: 'Close', minutes: CLOSE },
    ];
  }
}

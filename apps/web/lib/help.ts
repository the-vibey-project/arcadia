// The numbers the help page (/help) states, read from the rules that enforce them, so the page
// can never promise one thing while the site does another.
import { REVIEW_DUE, REVIEW_NEW } from '@arcadia/application';
import {
  CHALLENGE_SIZE,
  CHALLENGE_WINDOW_DAYS,
  DAYS_PER_FREEZE,
  LevelCurve,
  MAX_FREEZES,
  PASS_PERCENT,
  RETAKE_HOURS,
  STARTING_FREEZES,
  XpRules,
} from '@arcadia/domain';

const xp = new XpRules();
const levels = new LevelCurve();

export const HELP = {
  xp: {
    lesson: xp.award('lesson'),
    check: xp.award('check'),
    reviewCard: xp.award('review_card'),
    quiz: xp.award('assignment'),
    challenge: xp.award('challenge'),
    finalAssessment: xp.award('final_assessment'),
  },
  /** Where levels 2 to 5 start, in total XP. */
  levels: levelStarts(4),
  freezes: { start: STARTING_FREEZES, perDays: DAYS_PER_FREEZE, max: MAX_FREEZES },
  review: { due: REVIEW_DUE, fresh: REVIEW_NEW },
  challenge: { questions: CHALLENGE_SIZE, windowDays: CHALLENGE_WINDOW_DAYS },
  retakeHours: RETAKE_HOURS,
  passPercent: PASS_PERCENT,
} as const;

/** The total XP at which each of the next `count` levels after level 1 starts. */
function levelStarts(count: number): { level: number; xp: number }[] {
  const starts: { level: number; xp: number }[] = [];
  let total = 0;
  for (let i = 0; i < count; i += 1) {
    total = levels.levelOf(total).next;
    starts.push({ level: levels.levelOf(total).level, xp: total });
  }
  return starts;
}

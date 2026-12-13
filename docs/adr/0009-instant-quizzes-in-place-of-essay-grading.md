# ADR 0009: Instant multiple-choice quizzes in place of essay grading

- **Status:** Accepted. **Date:** 2026-12-12

## Context

The first assignments were written and code work. A written answer was graded against a rubric
by a model on Workers AI, whose free plan allows 10,000 neurons a day; instant grading had to
stay under 9,000, and each rubric needed a calibration run of about 420-500 neurons. Work the
budget could not cover waited in a grading queue that the operator's own machine leased from,
with an hourly email while it waited. Learners could appeal a grade, and an admin desk let the
operator override it. Code answers ran in a sandboxed harness.

That stack was costly to run inside the free plan, needed a machine to stay on, and put an
operator in the loop for every appeal. It was replaced the same day it was finished.

## Decision

- **Every assignment is a multiple-choice quiz, scored at once in the Worker.** No model is
  called to grade.
- **`QuizPolicy`** (`packages/domain/src/coursework/quiz-policy.ts`) keeps a quiz only when:
  - it has 6 to 12 questions, each with exactly one right choice;
  - each question carries a quote found verbatim in its unit's lessons;
  - the right answers are spread across positions;
  - the right choice is neither strictly the longest nor strictly the shortest in more than a
    third of the questions (`MAX_LENGTH_TELL_SHARE`);
  - it takes 0.25 to 2 hours, and its scenario is at most 250 words;
  - no prompt copies a practice check of the unit's lessons.
- **`course.yaml` is `arcadia.course/v2`**, quizzes only; a v1 file is refused. Each reviewed
  quiz becomes one private file, `assignments/<id>.json` (ADR 0005); the catalog lists titles
  and hours only.
- **Serving and scoring** (`OpenQuiz`, `SubmitQuiz`, `packages/application/src/quiz.ts`):
  `/api/assignments/<book>/<slug>` (paid tier) serves a set signed with `ActionTokenSigner`
  (action `quiz`), never the answers, and grades exactly what it served. One scored attempt per
  rolling 24 hours (`RETAKE_HOURS`), best score kept, the result in counts only. Attempts live in
  `assessment_attempt` as `quiz:<id>`; the first earns XP.
- **A graded course** (`isGradedCourse`, `packages/application/src/course.ts`) needs at least
  one quiz, a quiz for every unit, every quiz reviewed, and none its coursework outline asks for
  missing. Drafts alone grant nothing. Quizzes are 45% of the course grade (`GradePolicy`).

## Consequences

- Grading spends no Workers AI neurons and no model call; the usage alarms keep the neuron meter
  in case something spends it again (ADR 0011).
- The grading stack is gone from every layer: rubric scoring, calibration, the queue, appeals,
  the admin desk, the graders, the `AI` binding and its variables, and the CLI's grading and
  calibration commands.
- The grading tables (submissions, grades, the queue and its budget) were dropped when the
  migrations were folded into `migrations/0001_baseline.sql`; the schema has none of them.
  `notice_log` stays for the usage alarms.
- Quizzes are drafted at import time by `arcadia coursework` (outline first, then one quiz per
  unit) and reviewed before they publish.

## Alternatives considered

- **Rubric grading of written and code work by Workers AI**, with a local fallback and appeals:
  built and then removed.

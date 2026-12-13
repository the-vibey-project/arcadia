-- A signed-in learner's first answer to each in-lesson check: the attempt a grade counts.
-- checkId is "<lessonId>#<index>". Later answers are graded but never stored, so a learner can
-- retry freely without rewriting their record. Written by D1CheckAttempts; deleting a user
-- deletes their attempts.
create table "check_attempt" (
  "userId" text not null references "user" ("id") on delete cascade,
  "checkId" text not null,
  "correct" integer not null,
  "attemptedAt" text not null,
  primary key ("userId", "checkId")
) without rowid;

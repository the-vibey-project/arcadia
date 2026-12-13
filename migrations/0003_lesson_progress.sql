-- A signed-in learner's finished lessons: one row per (user, lesson), holding the first
-- finish as a UTC instant (YYYY-MM-DDTHH:MM:SS.sssZ, which orders correctly as text).
-- Written by D1ProgressStore; deleting a user deletes their progress.
create table "lesson_progress" (
  "userId" text not null references "user" ("id") on delete cascade,
  "lessonId" text not null,
  "completedAt" text not null,
  primary key ("userId", "lessonId")
) without rowid;

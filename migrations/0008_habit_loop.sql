-- The habit loop (M5 Plan 4). A learner's time zone (their local day decides the streak);
-- XP per local day, with whether the day counts toward the streak (streak and freezes are
-- derived from these rows, never stored); and each flashcard's FSRS state. Deleting a user
-- deletes all three.
create table "learner" (
  "userId" text not null primary key references "user" ("id") on delete cascade,
  "timeZone" text not null
) without rowid;

create table "activity_day" (
  "userId" text not null references "user" ("id") on delete cascade,
  "day" text not null,
  "xp" integer not null,
  "streak" integer not null,
  primary key ("userId", "day")
) without rowid;

create table "card_state" (
  "userId" text not null references "user" ("id") on delete cascade,
  "cardId" text not null,
  "due" text not null,
  "fsrs" text not null,
  primary key ("userId", "cardId")
) without rowid;

create index "card_state_due" on "card_state" ("userId", "due");

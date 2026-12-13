-- M5 Plan 6: the weekly challenge, the final assessment and certificates.
-- One row per attempt kind: `boss:<ISO week>` (one scored challenge a week, `books` lists the
-- books it drew on as `,a,b,`) or `final:<book>` (best score kept, one attempt a day).
create table "assessment_attempt" (
  "userId" text not null references "user" ("id") on delete cascade,
  "assessmentId" text not null,
  "best" integer not null,
  "attempts" integer not null,
  "lastAttemptAt" text not null,
  "books" text not null default '',
  primary key ("userId", "assessmentId")
) without rowid;

-- A certificate is frozen when issued; one per learner and book. Public by its id on /verify.
create table "certificate" (
  "id" text not null primary key,
  "userId" text not null references "user" ("id") on delete cascade,
  "book" text not null,
  "title" text not null,
  "percent" real not null,
  "letter" text not null,
  "hours" real not null,
  "credits" integer,
  "name" text not null,
  "issuedAt" text not null
) without rowid;

create unique index "certificate_user_book" on "certificate" ("userId", "book");

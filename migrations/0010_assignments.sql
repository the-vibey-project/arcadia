-- Assignments and grading (M5 Plan 5). A learner's submissions, each one's grade (the
-- learner's appeal and the operator's final decision live on it), the grading queue that the operator's machine
-- leases from, each rubric's calibration per model, and Workers AI neurons spent per UTC day.
-- Deleting a user deletes their submissions, and with them their grades and queued jobs.
create table "submission" (
  "id" text not null primary key,
  "userId" text not null references "user" ("id") on delete cascade,
  "assignmentId" text not null,
  "kind" text not null check ("kind" in ('written', 'code')),
  "rubricId" text,
  "body" text not null,
  "status" text not null check ("status" in ('queued', 'grading', 'graded', 'needs_adam')),
  "submittedAt" text not null
) without rowid;

create index "submission_user_assignment" on "submission" ("userId", "assignmentId");
create index "submission_status" on "submission" ("status");

create table "grade" (
  "submissionId" text not null primary key references "submission" ("id") on delete cascade,
  "rubricId" text,
  "criteria" text not null,
  "total" real not null,
  "max" real not null,
  "grader" text not null,
  "gradedAt" text not null,
  "seen" integer not null default 0,
  "appealNote" text,
  "appealedAt" text,
  "decided" integer not null default 0
) without rowid;

create table "grading_job" (
  "submissionId" text not null primary key references "submission" ("id") on delete cascade,
  "queuedAt" text not null,
  "leasedUntil" text,
  "attempts" integer not null default 0
) without rowid;

create index "grading_job_queued" on "grading_job" ("queuedAt");

create table "grader_calibration" (
  "rubricId" text not null,
  "model" text not null,
  "agreed" integer not null,
  "checkedAt" text not null,
  "detail" text not null,
  primary key ("rubricId", "model")
) without rowid;

create table "grader_usage" (
  "day" text not null primary key,
  "neurons" integer not null
) without rowid;

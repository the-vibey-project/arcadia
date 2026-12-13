-- The daily email to learners (M5 Plan 5, Task 12). On by default; the account page switch
-- and the one-click unsubscribe link turn it off. lastDailyEmailDay is the learner's local
-- date of the last one, so nobody gets two in a day. daily_email_day counts the emails
-- reserved on each UTC day, against the cap of 108.
alter table "learner" add column "dailyEmail" integer not null default 1;
alter table "learner" add column "lastDailyEmailDay" text;
create index "learner_daily_zone" on "learner" ("dailyEmail", "timeZone");

create table "daily_email_day" (
  "day" text not null primary key,
  "sent" integer not null
) without rowid;

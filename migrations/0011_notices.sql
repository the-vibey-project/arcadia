-- When each kind of notice to the site owner last went out (M5 Plan 5, Task 11). The hourly
-- grading check reads and writes one row, kind 'grading_waiting', and sends at most one email
-- every 12 hours.
create table "notice_log" (
  "kind" text not null primary key,
  "sentAt" text not null
) without rowid;

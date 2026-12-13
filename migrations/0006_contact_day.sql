-- How many contact messages went out each UTC day: the contact form stops at 50 so it never
-- uses up Brevo's 300 free emails a day, which sign-in links need too. One small row a day,
-- written by D1ContactQuota with one statement per message.
create table "contact_day" (
  "day" text not null primary key,
  "sent" integer not null
) without rowid;

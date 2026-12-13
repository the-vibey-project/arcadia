-- Cards reviewed per learner per local day, apart from XP, so the daily review can stop at its
-- limit (RateCards' DAILY_REVIEWS): one account cannot farm XP or spend D1's daily writes.
alter table "activity_day" add column "reviews" integer not null default 0;

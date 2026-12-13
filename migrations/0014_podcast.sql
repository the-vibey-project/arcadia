-- The Pro podcast feed (M6). A member's feed links carry this version; "Reset my podcast links"
-- adds 1, and every link issued before stops working at its next fetch.
alter table "learner" add column "podcastVersion" integer not null default 0;

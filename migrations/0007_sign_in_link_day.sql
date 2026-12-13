-- Sign-in links sent per UTC day, per counter: "all" (the whole site), "to:<hash of address>"
-- and "from:<hash of network>". RationedSignInLink stops at its limits so links never use up
-- Brevo's 300 free emails a day or flood one inbox. Only hashes are stored. The first link of
-- a day clears earlier days, so the table holds one day's rows.
create table "sign_in_link_day" (
  "day" text not null,
  "key" text not null,
  "sent" integer not null,
  primary key ("day", "key")
) without rowid;

-- Phase B2: the state of each live session room, so a server restart picks a running session up where it was.
create table if not exists live_rooms (
  id text primary key,
  state jsonb not null,
  updated_at bigint not null
);

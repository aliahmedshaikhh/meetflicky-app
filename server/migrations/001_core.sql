-- Flicky core tables (Phase B0). Times are milliseconds since 1970 (bigint), as in API-CONTRACT.md.
-- Each core table keeps the fields the server searches on as columns, and the rest of the record in `data`.

create table if not exists config (
  id int primary key default 1 check (id = 1),
  data jsonb not null,                       -- the defaults
  patch jsonb not null default '{}'::jsonb,  -- settings saved by staff in the portal
  updated_at bigint not null
);

create table if not exists users (
  id text primary key,
  role text not null check (role in ('parent', 'facilitator', 'school', 'admin')),
  staff_role text check (staff_role in ('owner', 'safeguarding', 'support', 'finance', 'programme')),
  email text not null,
  family_id text,
  school_id text,
  two_factor boolean not null default false,
  totp_secret text,                          -- never returned by the API
  data jsonb not null default '{}'::jsonb
);
create unique index if not exists users_email on users (lower(email));

create table if not exists families (
  id text primary key,
  code_hash text unique,                     -- HMAC of the 6-digit family code; the code itself is never stored
  data jsonb not null default '{}'::jsonb
);

create table if not exists children (
  id text primary key,
  family_id text not null references families (id) on delete cascade,
  squad_id text,
  data jsonb not null default '{}'::jsonb
);
create index if not exists children_family on children (family_id);
create index if not exists children_squad on children (squad_id);

create table if not exists squads (id text primary key, data jsonb not null default '{}'::jsonb);
create table if not exists schools (id text primary key, data jsonb not null default '{}'::jsonb);

-- Every other collection from the prototype, until the phase that owns it gives it its own table.
create table if not exists records (
  collection text not null,
  id text not null,
  data jsonb not null,
  primary key (collection, id)
);

create table if not exists web_sessions (
  token_hash text primary key,
  data jsonb not null,                       -- the session object auth.current() returns
  user_id text not null,
  created_at bigint not null,
  last_seen bigint not null,
  expires_at bigint not null,
  step_up_until bigint not null default 0
);
create index if not exists web_sessions_user on web_sessions (user_id);

create table if not exists email_links (
  token_hash text primary key,
  user_id text,                              -- null: no account yet (sign-up)
  email text not null,
  expires_at bigint not null,
  used_at bigint
);

create table if not exists auth_challenges (
  id_hash text primary key,
  user_id text not null,
  expires_at bigint not null,
  tries int not null default 0
);

create table if not exists code_tries (
  key text primary key,                      -- 'dev:<device>', 'ip:<address>', 'fam:<familyId>'
  n int not null default 0,
  until bigint not null default 0
);

create table if not exists outbox (
  id bigserial primary key,
  at bigint not null,
  to_email text not null,
  subject text not null,
  body text not null,
  link text,
  sent_at bigint
);

create table if not exists audit_log (
  id bigserial primary key,
  at bigint not null,
  by_user text not null,
  role text,
  action text not null,
  detail jsonb
);

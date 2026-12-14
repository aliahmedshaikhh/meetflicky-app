-- Phase B5: private files (signed consent forms, data exports). The bytes are stored encrypted outside the web folder;
-- they are only ever sent through a short-lived signed link.
create table if not exists files (
  id text primary key,
  kind text not null,          -- 'consent_form' | 'export'
  owner text not null,         -- signup id or family id
  name text not null,
  type text not null,
  size integer not null,
  at bigint not null,
  expires_at bigint            -- deleted after this (exports); null = kept with its record
);

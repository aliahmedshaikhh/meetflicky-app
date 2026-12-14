-- Phase B1: family codes can be shown again to the family's parent (family.revealCode), so besides the keyed hash used
-- for sign-in they are kept encrypted (AES-256-GCM with FLICKY_SECRET). Some made-up users may have no email.
alter table families add column if not exists code_enc text;
alter table users alter column email drop not null;
alter table users drop constraint if exists users_role_check;

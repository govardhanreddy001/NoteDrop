-- For installations that already have the original spaces table.
-- Apply before updating the app. The original description remains available
-- until the next write through the new app.
begin;
alter table public.spaces
  add column if not exists messages jsonb not null default '[]'::jsonb,
  add column if not exists editing boolean not null default false;
commit;

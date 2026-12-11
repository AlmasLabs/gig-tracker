-- Keepalive-tabell som GitHub Actions-jobben (.github/workflows/keepalive.yml)
-- leser fra, slik at Supabase-prosjektet ikke pauses ved inaktivitet.
-- Kjøres manuelt i Supabase SQL Editor. Trygt å kjøre flere ganger.

create table if not exists public.keepalive (id int primary key, note text default 'ping');
insert into public.keepalive (id) values (1) on conflict (id) do nothing;
alter table public.keepalive enable row level security;
drop policy if exists "keepalive read for anon" on public.keepalive;
create policy "keepalive read for anon" on public.keepalive for select to anon using (true);

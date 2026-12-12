-- =====================================================================
-- Festivaler: egen tabell, kobling fra konserter og backfill
-- =====================================================================
-- VIKTIG: Kjøres MANUELT i Supabase SQL Editor, steg for steg
-- (marker én blokk om gangen og kjør den). Kjøres ikke av appen eller CI.
--
-- Alt er additivt: ingen tabeller eller kolonner droppes. Appen fungerer
-- både før og etter at skriptet er kjørt.
--
-- Rekkefølge:
--   1. Steg 1: tabell, kolonne, indekser, RLS og trigger. Trygt å kjøre
--      flere ganger.
--   2. Steg 2: forhåndsvisning av ALLE stedsnavn med parentes.
--      STOPP her og se gjennom resultatet. Ikke alle parenteser er
--      festivaler (f.eks. "Rockefeller (Oslo)").
--   3. Oppdater festivallisten (allowlist) i steg 3 OG steg 4, slik at den
--      inneholder nøyaktig de festivalene som skal kobles. Listene i de to
--      stegene må være like.
--   4. Steg 3: forhåndsvisning av festival+år-gruppene backfillen vil lage.
--   5. Steg 4: backfill. Kan kjøres flere ganger uten duplikater.
--   6. Steg 5: kontrollspørring.
--
-- STATUS: Backfillen (steg 4) er kjørt i databasen med festivallisten
-- slik den står i steg 3 og 4 (7 navn). En ny kjøring endrer ingenting
-- for konserter som allerede er koblet.
--
-- Steg 2, 3 og 4 ligger inne i /* ... */. Fjern kommentarlinjene rundt
-- steget (eller marker bare innholdet) for å kjøre det.
-- =====================================================================


-- =====================================================================
-- Steg 1: tabell, kolonne, indekser, RLS og trigger
-- =====================================================================

create table if not exists public.festivals (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users (id),
  name       text not null,
  year       int  not null,
  created_at timestamptz default now()
);

-- Én rad per bruker, festival (uten hensyn til store/små bokstaver) og år.
create unique index if not exists festivals_user_name_year_key
  on public.festivals (user_id, lower(name), year);

alter table public.concerts
  add column if not exists festival_id uuid
  references public.festivals (id) on delete set null;

create index if not exists concerts_festival_id_idx
  on public.concerts (festival_id);

-- RLS: lesing for alle (som concerts, frem til fase 2), skriving bare egne rader.
alter table public.festivals enable row level security;

drop policy if exists "Festivals are readable by everyone" on public.festivals;
create policy "Festivals are readable by everyone" on public.festivals
  for select to anon, authenticated using (true);

drop policy if exists "Users insert own festivals" on public.festivals;
create policy "Users insert own festivals" on public.festivals
  for insert to authenticated with check (auth.uid() = user_id);

drop policy if exists "Users update own festivals" on public.festivals;
create policy "Users update own festivals" on public.festivals
  for update to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "Users delete own festivals" on public.festivals;
create policy "Users delete own festivals" on public.festivals
  for delete to authenticated using (auth.uid() = user_id);

-- Trigger: en konsert kan bare peke på en festival med samme user_id.
-- festival_id = null er alltid lov (også når en festival slettes og
-- "on delete set null" nuller ut koblingen).
create or replace function public.concerts_check_festival_owner()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.festival_id is not null and not exists (
    select 1
    from public.festivals f
    where f.id = new.festival_id
      and f.user_id = new.user_id
  ) then
    raise exception 'festival_id % tilhører ikke samme bruker som konserten', new.festival_id
      using errcode = '23514';
  end if;
  return new;
end;
$$;

drop trigger if exists concerts_check_festival_owner on public.concerts;
create trigger concerts_check_festival_owner
  before insert or update of festival_id, user_id on public.concerts
  for each row execute function public.concerts_check_festival_owner();

-- Be API-et (PostgREST) laste inn skjemaet på nytt, slik at appen ser
-- den nye tabellen og relasjonen med en gang.
notify pgrst, 'reload schema';


-- =====================================================================
-- Steg 2: forhåndsvisning – alle stedsnavn med parentes
-- =====================================================================
-- Viser hvert venue_name som slutter på "(...)", delt i sted og innhold
-- i parentesen, med antall konserter og år. Se gjennom listen og avgjør
-- hvilke parenteser som er festivaler. Den siste spørringen viser
-- konserter der venue_name er et festivalnavn uten parentes
-- (f.eks. 'Trænafestivalen'), og om adressefeltet også har parentes.
/*
select
  trim(m[1])                                       as sted_etter_backfill,
  trim(m[2])                                       as innhold_i_parentes,
  venue_name,
  count(*)                                         as konserter,
  string_agg(distinct extract(year from concert_date::date)::text, ', ') as aar
from (
  select venue_name, concert_date,
         regexp_match(venue_name, '^(.*\S)\s*\(([^()]+)\)\s*$') as m
  from public.concerts
  where festival_id is null
) p
where m is not null
group by venue_name, m[1], m[2]
order by innhold_i_parentes, sted_etter_backfill;

select venue_name, count(*) as konserter
from public.concerts
where festival_id is null
  and venue_name !~ '\(' and venue_name ilike '%festival%'
group by venue_name
order by venue_name;

select count(*) as adresser_med_parentes
from public.concerts
where address ~ '\(';
*/


-- =====================================================================
-- Steg 3: forhåndsvisning – festival+år-gruppene backfillen vil lage
-- =====================================================================
-- Bare navn i allowlist blir festivaler. Navnet lagres slik det står i
-- listen. Konserter der venue_name ER et festivalnavn i listen
-- (f.eks. 'Trænafestivalen') kobles også, og venue_name beholdes.
-- HOLD LISTEN LIK DEN I STEG 4.
/*
with allowlist(name) as (
  values
    ('Norway Rock Festival'),
    ('Vikafestivalen'),
    ('Parkenfestivalen'),
    ('Trænafestivalen'),
    ('Mons Petter-festivalen'),
    ('Trondheim Rock Festival'),
    ('Trondheim Rocks')
),
parsed as (
  select c.id, c.user_id, c.venue_name, c.concert_date,
         regexp_match(c.venue_name, '^(.*\S)\s*\(([^()]+)\)\s*$') as m
  from public.concerts c
  where c.festival_id is null
    and c.user_id is not null
    and c.concert_date is not null
),
candidates as (
  select
    p.id,
    p.user_id,
    coalesce(a1.name, a2.name)                          as festival_name,
    extract(year from p.concert_date::date)::int         as year,
    case when a1.name is not null then trim(p.m[1]) else p.venue_name end as new_venue_name
  from parsed p
  left join allowlist a1 on lower(trim(p.m[2]))      = lower(a1.name)
  left join allowlist a2 on lower(trim(p.venue_name)) = lower(a2.name)
  where a1.name is not null or a2.name is not null
)
select
  festival_name,
  year,
  count(*)                                              as konserter,
  string_agg(distinct new_venue_name, ' | ')            as steder_etter_backfill
from candidates
group by user_id, festival_name, year
order by festival_name, year;
*/


-- =====================================================================
-- Steg 4: backfill
-- =====================================================================
-- Idempotent:
--   * festivaler settes inn med "on conflict do nothing",
--   * bare konserter med festival_id = null oppdateres,
--   * suffikset fjernes i samme oppdatering, så en ny kjøring finner ingenting.
-- Konserter uten user_id hoppes over (festivals.user_id er not null).
-- Triggeren fra steg 1 godtar koblingen fordi festivalen alltid har
-- samme user_id som konserten.
-- HOLD LISTEN LIK DEN I STEG 3.
/*
begin;

create temp table festival_backfill on commit drop as
with allowlist(name) as (
  values
    ('Norway Rock Festival'),
    ('Vikafestivalen'),
    ('Parkenfestivalen'),
    ('Trænafestivalen'),
    ('Mons Petter-festivalen'),
    ('Trondheim Rock Festival'),
    ('Trondheim Rocks')
),
parsed as (
  select c.id, c.user_id, c.venue_name, c.concert_date,
         regexp_match(c.venue_name, '^(.*\S)\s*\(([^()]+)\)\s*$') as m
  from public.concerts c
  where c.festival_id is null
    and c.user_id is not null
    and c.concert_date is not null
)
select
  p.id,
  p.user_id,
  coalesce(a1.name, a2.name)                          as festival_name,
  extract(year from p.concert_date::date)::int         as year,
  case when a1.name is not null then trim(p.m[1]) else p.venue_name end as new_venue_name
from parsed p
left join allowlist a1 on lower(trim(p.m[2]))      = lower(a1.name)
left join allowlist a2 on lower(trim(p.venue_name)) = lower(a2.name)
where a1.name is not null or a2.name is not null;

insert into public.festivals (user_id, name, year)
select distinct user_id, festival_name, year
from festival_backfill
on conflict (user_id, (lower(name)), year) do nothing;

update public.concerts c
set festival_id = f.id,
    venue_name  = b.new_venue_name
from festival_backfill b
join public.festivals f
  on f.user_id = b.user_id
 and lower(f.name) = lower(b.festival_name)
 and f.year = b.year
where c.id = b.id
  and c.festival_id is null;

commit;
*/


-- =====================================================================
-- Steg 5: kontroll
-- =====================================================================
-- Per bruker: antall festivaler, konserter med/uten festival, besøk
-- (festivaler i bruk + konserter uten festival), unike steder, og hvor
-- mange stedsnavn som fortsatt har parentes.
select
  c.user_id,
  (select count(*) from public.festivals f where f.user_id = c.user_id) as festivaler,
  count(*)                                                    as konserter,
  count(*) filter (where c.festival_id is not null)           as med_festival,
  count(*) filter (where c.festival_id is null)               as uten_festival,
  count(distinct c.festival_id)
    + count(*) filter (where c.festival_id is null)           as besok,
  count(distinct lower(trim(c.venue_name)))                   as unike_steder,
  count(*) filter (where c.venue_name ~ '\(')                 as stedsnavn_med_parentes
from public.concerts c
where c.user_id is not null
group by c.user_id
order by konserter desc;

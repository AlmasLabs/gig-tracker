-- =====================================================================
-- Fase 1: sikring av RLS-policyer for gig-tracker
-- =====================================================================
-- VIKTIG: Dette skriptet kjøres MANUELT i Supabase SQL Editor,
-- steg for steg (marker én blokk om gangen og kjør den).
-- Det kjøres ikke automatisk av appen eller av CI.
--
-- Rekkefølge:
--   1. Kjør tellingen under og les resultatet.
--   2. Kjør policy-endringene for concerts og feedback.
--   3. NOT NULL på concerts.user_id kan FØRST kjøres når tellingen i
--      steg 1 gir 0. Finnes det konserter uten eier, må de ryddes
--      (gis eier eller slettes) før linjen nederst tas i bruk.
-- =====================================================================


-- Steg 1: Sjekk først om det finnes konserter uten eier
select count(*) from concerts where user_id is null;


-- Steg 2a: Bare innloggede kan legge inn sine egne konserter
drop policy if exists "Allow insert for everyone" on concerts;
create policy "Users insert own concerts" on concerts
  for insert to authenticated with check (auth.uid() = user_id);


-- Steg 2b: Admin kan slette feedback
drop policy if exists "Admin can delete feedback" on feedback;
create policy "Admin can delete feedback" on feedback
  for delete to authenticated
  using (auth.uid() = '909efde9-653a-4fce-a026-10a7a984e109'::uuid);


-- Steg 3: Kjøres bare når tellingen i steg 1 er 0.
-- Fjern kommentartegnene og kjør linjen for seg selv.
-- alter table concerts alter column user_id set not null;

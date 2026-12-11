-- =====================================================================
-- Unikt brukernavn uten hensyn til store/små bokstaver
-- =====================================================================
-- VIKTIG: Kjøres MANUELT i Supabase SQL Editor, steg for steg.
--
-- Steg 1: Kjør først denne sjekken for duplikater:
--
--   select lower(username), count(*) from profiles group by 1 having count(*) > 1;
--
-- STOPP hvis den gir rader. Da finnes det brukernavn som bare skiller seg
-- på store/små bokstaver, og indeksen under vil feile. Duplikatene må
-- ryddes (gis nytt brukernavn) før steg 2.
--
-- Steg 2: Kjør bare når sjekken over gir 0 rader.
--
-- Appen (app/page.tsx) gir en forståelig melding når registrering feiler
-- på denne indeksen (feilkode 23505).
-- =====================================================================

create unique index profiles_username_lower_key on profiles (lower(username));

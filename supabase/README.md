# Supabase – sikkerhet og vedlikehold

Denne mappen inneholder SQL-skript som kjøres **manuelt** i Supabase SQL Editor.
Ingenting her kjøres automatisk av appen eller av CI.

| Fil | Hva |
|---|---|
| `001_tighten_rls.sql` | Fase 1: strammer inn RLS-policyer for `concerts` og `feedback` |
| `002_unique_username.sql` | Unikt brukernavn uten hensyn til store/små bokstaver |
| `003_festivals.sql` | Tabellen `festivals`, `concerts.festival_id`, RLS, eier-trigger og backfill fra `venue_name` |
| `keepalive.sql` | Lager tabellen som keepalive-jobben i GitHub Actions leser fra |

## Festivaler (`003_festivals.sql`)

Før dette ble festivalen lagret som suffiks i stedsnavnet, f.eks. `Øyesletta (Norway Rock Festival)`.
Det gjorde at statistikken telte hver konsert som et eget besøk.

### Datamodell
- `festivals`: én rad = én utgave av en festival = ett besøk
  (`id`, `user_id`, `name`, `year`, `created_at`). Unik på `(user_id, lower(name), year)`.
- `concerts.festival_id`: valgfri kobling (`on delete set null`). Sted og koordinater ligger
  fortsatt på konserten.
- **Trigger** `concerts_check_festival_owner`: en konsert kan bare peke på en festival med samme
  `user_id`. `null` er alltid lov.

### Policyer på festivals
- **Lesing:** alle (som `concerts`, slik at `/share/[username]` kan vise festivalnavn). Strammes inn
  sammen med `concerts` i fase 2.
- **Innsetting / endring / sletting:** bare egne rader (`auth.uid() = user_id`).

### Kjøring
1. Steg 1 (skjema) kan kjøres når som helst, og flere ganger.
2. Steg 2 viser **alle** stedsnavn med parentes. Se gjennom før backfill: ikke alle parenteser er
   festivaler.
3. Rett festivallisten (allowlist) i steg 3 og 4 – listene må være like.
4. Steg 3 viser festival+år-gruppene backfillen vil lage. Steg 4 er selve backfillen
   (i én transaksjon, idempotent). Bare navn i listen kobles; suffikset fjernes fra `venue_name`.
   Konserter der `venue_name` *er* et festivalnavn i listen (f.eks. `Trænafestivalen`) kobles uten
   at stedsnavnet endres.
5. Steg 5 viser per bruker: festivaler, konserter med/uten festival, besøk og unike steder.

`address` endres ikke av backfillen. Steg 2 teller hvor mange adresser som har parentes.

### Status
Steg 1–4 er **kjørt** i databasen. Backfillen brukte denne festivallisten (samme i steg 3 og 4):

- Norway Rock Festival
- Vikafestivalen
- Parkenfestivalen
- Trænafestivalen
- Mons Petter-festivalen
- Trondheim Rock Festival
- Trondheim Rocks

Resultat fra steg 5 etter backfill:

| Tall | Verdi |
|---|---|
| Festivaler (festival+år) | 11 |
| Konserter | 135 |
| Med festival | 95 |
| Uten festival | 40 |
| Besøk (11 festivaler + 40 konserter uten festival) | 51 |
| Unike steder | 24 |
| Stedsnavn med parentes | 0 |

Backfillen er idempotent, så å kjøre steg 4 på nytt endrer ikke konserter som allerede er koblet.
Nye festivaler opprettes fra appen.

## Nåværende policyer

### concerts
- **Lesing:** Konserter kan leses av alle, også av brukere som ikke er logget inn. Det er
  bevisst foreløpig, fordi den offentlige delingssiden `/share/[username]` henter konsertene til en
  bruker uten innlogging.
- **Innsetting:** Var åpen for alle (`"Allow insert for everyone"`). `001_tighten_rls.sql` erstatter
  den med `"Users insert own concerts"`, slik at bare innloggede kan legge inn konserter, og bare med
  sin egen `user_id`.
- **Eier:** `user_id` kan i dag være `null`. Når det ikke finnes konserter uten eier, bør kolonnen
  settes til `not null` (linjen ligger utkommentert nederst i skriptet).

Merk: `AddConcertForm.tsx` setter `user_id` fra innlogget bruker. Hvis innsettingen skjer før
brukeren er hentet, sendes `user_id = null`, og den nye policyen vil da avvise innsettingen.
Det er riktig oppførsel, men gir en feilmelding i appen.

### feedback
- `001_tighten_rls.sql` legger til `"Admin can delete feedback"`, som lar admin-brukeren
  (`909efde9-653a-4fce-a026-10a7a984e109`) slette feedback. Dette trengs av `/admin/feedback`.

### Fase 2 (senere)
Konserter bør være **private som standard**. Forslag: legg til et `is_public`-felt på `profiles`,
og la lesepolicyen på `concerts` tillate lesing bare når
- `auth.uid() = user_id` (egne konserter), eller
- eierens profil har `is_public = true` (for `/share/[username]`).

## Storage (`storage.objects`)

Storage-policyene er i dag for åpne:
- de sjekker ikke hvilken bøtte (`bucket_id`) objektet ligger i, så de gjelder alle bøtter,
- det finnes ingen policyer for UPDATE og DELETE.

### Hvordan appen laster opp i dag
`components/Concerts/AddConcertForm.tsx` laster opp til bøtta **`concert-photos`** med et
tilfeldig filnavn rett i roten av bøtta:

```
concert-photos/<tilfeldig>.<filendelse>
```

Bildene vises via `getPublicUrl`, altså er bøtta offentlig for lesing. Filstien inneholder
**ikke** bruker-ID, så det er i dag ikke mulig å skrive en policy som skiller én brukers filer fra
en annens. Når et bilde fjernes fra en konsert, slettes bare URL-en fra konserten, ikke selve filen.

### Hva bør strammes inn
1. Alle policyer på `storage.objects` bør begrenses til `bucket_id = 'concert-photos'`.
2. Opplasting (INSERT) bør bare tillates for innloggede brukere.
3. Filstien bør endres i appen til å starte med bruker-ID, for eksempel
   `concert-photos/<user_id>/<tilfeldig>.<filendelse>`. Da kan policyene kreve at første mappe i
   stien er `auth.uid()`.
4. Med det på plass kan det legges til UPDATE- og DELETE-policyer som bare lar eieren endre eller
   slette sine egne filer. Appen kan da også slette filen når et bilde fjernes.
5. Eksisterende filer i roten av bøtta må flyttes eller beholdes som de er; det må avklares før
   de nye policyene tas i bruk.

SQL for storage skrives ikke ennå, fordi punkt 3 krever en endring i app-koden.

## Keepalive

Gratisprosjekter i Supabase pauses etter en periode uten aktivitet. For å unngå det finnes
tabellen `public.keepalive` (se `keepalive.sql`):

- Den har nøyaktig én rad (`id = 1`, `note = 'ping'`).
- RLS er slått på, og den eneste policyen er `"keepalive read for anon"`, som gir **lesetilgang
  for `anon`**. Ingen kan skrive til tabellen via API-et.
- GitHub Actions-jobben `.github/workflows/keepalive.yml` kjører hver sjette time (og kan startes
  manuelt) og gjør en `select id ... limit 1` mot tabellen via REST-API-et.
- Jobben bruker repo-secrets `SUPABASE_URL` og `SUPABASE_ANON_KEY`. Ingen nøkler ligger i repoet.

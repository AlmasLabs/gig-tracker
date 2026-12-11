# gig-tracker

En app for å holde oversikt over konserter du har vært på. Du kan legge inn konserter med
artist, sted (med Google Maps-søk), dato og bilder, se dem på kart og i statistikk, og dele
oversikten din offentlig på `/share/<brukernavn>`.

Bygget med Next.js 16, Supabase (database, innlogging og bildelagring) og driftet på Vercel.

## Miljøvariabler

Legg disse i `.env.local` i rotmappen (lokalt) og i Vercel (produksjon):

| Navn | Brukes til |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Adressen til Supabase-prosjektet |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Offentlig (anon) nøkkel til Supabase |
| `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` | Google Maps og stedssøk |
| `NEXT_PUBLIC_SETLIST_API_KEY` | Oppslag mot setlist.fm |

**`.env.local` skal aldri i git.** Den er dekket av `.env*` i `.gitignore`.

## Kommandoer

```bash
npm install      # installer avhengigheter
npm run dev      # utviklingsserver på http://localhost:3000
npm run build    # produksjonsbygg
npm run start    # kjør produksjonsbygget lokalt
npm run lint     # kjør ESLint
```

## Supabase

SQL-skript og dokumentasjon av policyer ligger i [`supabase/`](supabase/README.md).
Skriptene kjøres manuelt i Supabase SQL Editor.

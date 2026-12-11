# Sikkerhetsnotater – avhengigheter

Kilde: `npm audit` (kun lesing), kjørt 2026-12-11 på grenen `fase-1-sikring`.
Ingen pakker er oppgradert ennå.

**Totalt:** 21 sårbarheter (2 kritiske, 9 høye, 9 moderate, 1 lav).
Med `npm audit --omit=dev` (bare pakker appen trenger i produksjon) gjenstår 7
(1 kritisk, 5 høye, 1 moderat).

## Kritiske og høye

| Pakke | Alvor | Kommer fra | Hvor |
|---|---|---|---|
| `next` 16.2.1 | **Kritisk** | direkte avhengighet | **Selve appen** |
| `sharp` 0.34.5 | Høy | `next` | Appen (bildeoptimalisering i Next) |
| `postcss` 8.4.31 / 8.5.8 | Høy | `next`, `@tailwindcss/postcss` | Byggesteg (CSS) |
| `nanoid` 3.3.11 | Høy | `postcss` | Byggesteg (CSS) |
| `source-map-js` 1.2.1 | Høy | `postcss`, `@tailwindcss/node` | Byggesteg (CSS) |
| `ws` 8.20.0 | Høy | `@supabase/supabase-js` → `realtime-js` | Appen (bare på server; nettleseren bruker innebygd WebSocket) |
| `cross-spawn` 7.0.6 | **Kritisk** | `eslint` | Bare dev-verktøy |
| `js-yaml` 4.1.1 | Høy | `eslint` | Bare dev-verktøy |
| `brace-expansion` 1.1.13 / 5.0.5 | Høy | `eslint`, `typescript-eslint` | Bare dev-verktøy |
| `browserslist` 4.28.2 | Høy | `eslint-config-next` → `@babel/core` | Bare dev-verktøy |
| `zod` 4.3.6 | Høy | `eslint-config-next` → `eslint-plugin-react-hooks` | Bare dev-verktøy |

### Viktigst: `next`
`package.json` låser `next` til nøyaktig `16.2.1`. Den versjonen har en lang rekke kjente
sårbarheter, blant annet omgåelse av middleware/proxy, cache-forgiftning, SSRF, XSS og flere
fjernkjøring av kode (RCE) i bildeoptimaliseringen og `use cache`. Noen gjelder bare oppsett
appen ikke bruker (f.eks. Windows-servere, Pages Router med i18n), men flere gjelder App Router
generelt. Appen er live, så dette bør prioriteres.

## Hva er trygt å oppgradere

1. **`next` til 16.5.1, og `eslint-config-next` til samme versjon.** Det er samme hovedversjon
   (16), så det skal ikke være brytende endringer, og det fikser også `sharp`, `postcss`,
   `nanoid` og `source-map-js` under `next`. Krever endring i `package.json` (versjonen er låst).
   Kjør `npm run build` og test innlogging, opplasting av bilder og `/share/<brukernavn>` etterpå.
2. **`@supabase/supabase-js` innenfor `^2`** (`npm update @supabase/supabase-js`) for nyere `ws`.
   Ingen endring i `package.json` trengs.
3. **Dev-verktøy (`eslint`, `typescript-eslint`, `@tailwindcss/postcss` m.fl.)** kan oppdateres
   med `npm audit fix` (uten `--force`). Alle har rettelser innenfor samme hovedversjon. Disse
   påvirker ikke appen i produksjon, så risikoen ved å vente er lav.

Ikke bruk `npm audit fix --force`, siden det kan hoppe over hovedversjoner.

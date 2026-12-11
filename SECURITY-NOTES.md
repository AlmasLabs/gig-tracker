# Sikkerhetsnotater – avhengigheter

## Status

Kilde: `npm audit` (kun lesing), kjørt 2026-12-11 på grenen `oppgrader-next`.

**0 sårbarheter** etter oppgraderingen til `next` 16.5.1
(var 21: 2 kritiske, 9 høye, 9 moderate, 1 lav).

Dette ble gjort:
- `next` og `eslint-config-next` 16.2.1 → 16.5.1 (fortsatt låst til nøyaktig versjon)
- `@supabase/supabase-js` 2.101.1 → 2.120.0 via lockfilen (`ws` er ikke lenger en avhengighet)
- `npm audit fix` (uten `--force`) for dev-verktøyene

Ikke bruk `npm audit fix --force`, siden det kan hoppe over hovedversjoner.

## Historikk

### 2026-12-11 – før oppgraderingen (`next` 16.2.1)

`npm audit` meldte 21 sårbarheter (2 kritiske, 9 høye, 9 moderate, 1 lav). Med
`npm audit --omit=dev` gjensto 7 (1 kritisk, 5 høye, 1 moderat).

- **I selve appen:** `next` 16.2.1 (kritisk: blant annet omgåelse av middleware/proxy,
  cache-forgiftning, SSRF, XSS og fjernkjøring av kode i bildeoptimaliseringen), og via `next`
  også `sharp`, `postcss`, `nanoid` og `source-map-js` (høye). `ws` (høy) via
  `@supabase/supabase-js`.
- **Bare dev-verktøy:** `cross-spawn` (kritisk), `js-yaml`, `brace-expansion`, `browserslist`
  og `zod` (høye), alle via eslint.
- **Anbefalt tiltak:** `next` og `eslint-config-next` til 16.5.1, `@supabase/supabase-js`
  innenfor `^2`, og `npm audit fix` uten `--force` for dev-verktøyene. Alt er nå gjort.

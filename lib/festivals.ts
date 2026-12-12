import { supabase } from '@/lib/supabaseClient'
import type { Concert, Festival } from '@/lib/types'

// Henter konserter med festivalen som embed. Finnes ikke festivals-tabellen
// (supabase/003_festivals.sql er ikke kjørt), feiler embed-spørringen, og vi
// faller tilbake til en vanlig select('*'). Da er festivalsAvailable = false.
export async function fetchConcertsForUser(
  userId: string
): Promise<{ concerts: Concert[] | null; festivalsAvailable: boolean }> {
  const withFestival = await supabase
    .from('concerts')
    .select('*, festival:festivals(id, name, year)')
    .eq('user_id', userId)
    .order('concert_date', { ascending: false })

  if (!withFestival.error && withFestival.data) {
    return { concerts: withFestival.data as Concert[], festivalsAvailable: true }
  }

  const plain = await supabase
    .from('concerts')
    .select('*')
    .eq('user_id', userId)
    .order('concert_date', { ascending: false })

  return {
    concerts: !plain.error && plain.data ? (plain.data as Concert[]) : null,
    festivalsAvailable: false,
  }
}

// Brukerens egne festivaler (til forslag i skjemaet). Tom liste ved feil.
export async function fetchUserFestivals(userId: string): Promise<Festival[]> {
  const { data, error } = await supabase
    .from('festivals')
    .select('id, name, year')
    .eq('user_id', userId)
    .order('year', { ascending: false })
  if (error || !data) return []
  return data as Festival[]
}

// Finner festivalen med samme navn (uten hensyn til store/små bokstaver) og
// år for brukeren, eller oppretter den. Tomt navn gir null (ingen festival).
export async function resolveFestivalId(
  userId: string,
  name: string,
  year: number
): Promise<string | null> {
  const trimmed = name.trim().replace(/\s+/g, ' ')
  if (!trimmed) return null
  if (!Number.isInteger(year)) throw new Error('Ugyldig år for festivalen')

  const findExisting = async () => {
    const { data, error } = await supabase
      .from('festivals')
      .select('id, name')
      .eq('user_id', userId)
      .eq('year', year)
    if (error) throw error
    const wanted = trimmed.toLowerCase()
    return (data ?? []).find((f) => String(f.name).toLowerCase() === wanted)?.id as string | undefined
  }

  const existing = await findExisting()
  if (existing) return existing

  const { data, error } = await supabase
    .from('festivals')
    .insert([{ user_id: userId, name: trimmed, year }])
    .select('id')
    .single()

  if (!error && data) return data.id as string

  // 23505 = unik-indeksen slo til (opprettet samtidig): hent den som finnes.
  // Hvis sammenligningen i JS ikke traff (f.eks. ulik små-bokstav-regel enn
  // Postgres sin lower()), slå opp case-insensitivt i databasen.
  if (error?.code === '23505') {
    const again = await findExisting()
    if (again) return again
    const pattern = trimmed.replace(/[\\%_]/g, (ch) => `\\${ch}`)
    const { data: match } = await supabase
      .from('festivals')
      .select('id')
      .eq('user_id', userId)
      .eq('year', year)
      .ilike('name', pattern)
      .limit(1)
      .maybeSingle()
    if (match?.id) return match.id as string
  }
  throw error ?? new Error('Kunne ikke opprette festival')
}

// Sletter en festival som ikke lenger har konserter. Best effort: feil ignoreres.
export async function deleteFestivalIfEmpty(festivalId: string | null | undefined) {
  if (!festivalId) return
  try {
    const { count, error } = await supabase
      .from('concerts')
      .select('id', { count: 'exact', head: true })
      .eq('festival_id', festivalId)
    if (error || count !== 0) return
    await supabase.from('festivals').delete().eq('id', festivalId)
  } catch {
    // Ignoreres: en tom festival skader ikke statistikken (den telles via konserter).
  }
}

// Ett besøk = én festival+år, eller én konsert som ikke er på en festival.
export const visitKey = (concert: Concert) =>
  concert.festival_id ? `f:${concert.festival_id}` : `c:${concert.id}`

export const countVisits = (concerts: Concert[]) => new Set(concerts.map(visitKey)).size

export const festivalLabel = (festival: Pick<Festival, 'name' | 'year'>) =>
  `${festival.name} ${festival.year}`

export type GigListItem =
  | { kind: 'concert'; key: string; concert: Concert }
  | { kind: 'festival'; key: string; festival: NonNullable<Concert['festival']>; concerts: Concert[] }

// Grupperer konserter per festival+år. Rekkefølgen i listen beholdes: en
// festival plasseres der dens første (nyeste) konsert står. Konsertene inne i
// en festival sorteres kronologisk (dag 1 først).
export function groupConcerts(concerts: Concert[]): GigListItem[] {
  const items: GigListItem[] = []
  const festivalItems = new Map<string, Extract<GigListItem, { kind: 'festival' }>>()

  for (const concert of concerts) {
    if (concert.festival_id && concert.festival) {
      let item = festivalItems.get(concert.festival_id)
      if (!item) {
        item = { kind: 'festival', key: `f:${concert.festival_id}`, festival: concert.festival, concerts: [] }
        festivalItems.set(concert.festival_id, item)
        items.push(item)
      }
      item.concerts.push(concert)
    } else {
      items.push({ kind: 'concert', key: `c:${concert.id}`, concert })
    }
  }

  for (const item of festivalItems.values()) {
    item.concerts.sort((a, b) => String(a.concert_date).localeCompare(String(b.concert_date)))
  }
  return items
}

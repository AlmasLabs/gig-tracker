// Felles typer for data fra Supabase.

export interface Festival {
  id: string
  name: string
  year: number
  user_id?: string
  created_at?: string
}

export interface Concert {
  id: string | number
  user_id: string | null
  artist_name: string | null
  venue_name: string | null
  address: string | null
  concert_date: string
  lat: number | string | null
  lng: number | string | null
  event_img_url: string[] | string | null
  // Finnes bare når supabase/003_festivals.sql er kjørt.
  festival_id?: string | null
  // Hentes med en embed (festival:festivals(...)). null når konserten ikke er på en festival.
  festival?: Pick<Festival, 'id' | 'name' | 'year'> | null
}

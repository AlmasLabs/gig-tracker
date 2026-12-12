'use client'
import { useState } from 'react'
import { ChevronDown, Tent, MapPin, Calendar } from 'lucide-react'
import TicketCard from './TicketCard'
import { useTranslation } from '@/app/context/LanguageContext'
import type { Concert } from '@/lib/types'

interface FestivalGroupCardProps {
  festival: NonNullable<Concert['festival']>
  concerts: Concert[]
  // Når søket er aktivt vises konsertene alltid.
  forceOpen?: boolean
  onEdit?: (concert: Concert) => void
  onDelete?: (id: string | number) => void
}

const formatDay = (value: string) => {
  const d = new Date(value)
  return isNaN(d.getTime())
    ? ''
    : d.toLocaleDateString('nb-NO', { day: '2-digit', month: 'short' }).toUpperCase()
}

export default function FestivalGroupCard({ festival, concerts, forceOpen = false, onEdit, onDelete }: FestivalGroupCardProps) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const isOpen = open || forceOpen

  const count = concerts.length
  const countText = count === 1
    ? t.nav.festival_concerts_one
    : t.nav.festival_concerts.replace('{count}', String(count))

  const venues = Array.from(new Set(concerts.map((c) => c.venue_name).filter(Boolean)))
  const first = formatDay(concerts[0]?.concert_date)
  const last = formatDay(concerts[concerts.length - 1]?.concert_date)
  const dateRange = first === last ? first : `${first} – ${last}`
  const coverImage = concerts
    .map((c) => (Array.isArray(c.event_img_url) ? c.event_img_url[0] : null))
    .find(Boolean)

  return (
    <div className="md:col-span-2 bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-lg hover:border-fuchsia-500/60 transition-all">
      <button
        type="button"
        onClick={() => setOpen(!isOpen)}
        aria-expanded={isOpen}
        title={isOpen ? t.nav.festival_hide : t.nav.festival_show}
        className="relative w-full flex items-stretch text-left group"
      >
        {coverImage && (
          <div className="absolute inset-0 z-0">
            <img src={coverImage} alt="" className="w-full h-full object-cover opacity-15 grayscale group-hover:opacity-30 group-hover:grayscale-0 transition-all duration-500" />
            <div className="absolute inset-0 bg-gradient-to-r from-slate-950 via-slate-950/80 to-transparent" />
          </div>
        )}
        <div className="w-3 bg-fuchsia-600 flex-shrink-0 relative z-10" />
        <div className="relative z-10 p-4 flex-1 min-w-0 flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-fuchsia-500/10 border border-fuchsia-500/30 flex items-center justify-center text-fuchsia-400 flex-shrink-0">
            <Tent size={22} aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="font-black text-xl italic tracking-tighter uppercase leading-none truncate text-white group-hover:text-fuchsia-400 transition-colors">
              {festival.name} {festival.year}
              <span className="text-fuchsia-500 not-italic text-sm font-black tracking-normal"> · {countText}</span>
            </h3>
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-400 font-bold">
              {venues.length > 0 && (
                <span className="flex items-center gap-1 min-w-0">
                  <MapPin size={12} className="text-fuchsia-500 flex-shrink-0" aria-hidden="true" />
                  <span className="truncate">{venues.join(' · ')}</span>
                </span>
              )}
              {dateRange && (
                <span className="flex items-center gap-1">
                  <Calendar size={12} className="text-fuchsia-500 flex-shrink-0" aria-hidden="true" />
                  {dateRange}
                </span>
              )}
            </div>
          </div>
          <ChevronDown size={18} className={`text-slate-500 flex-shrink-0 transition-transform ${isOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
        </div>
      </button>

      {isOpen && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-4 pt-0 mt-4">
          {concerts.map((concert) => (
            <TicketCard
              key={concert.id}
              concert={concert}
              hideFestival
              onEdit={onEdit}
              onDelete={onDelete}
            />
          ))}
        </div>
      )}
    </div>
  )
}

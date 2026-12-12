'use client'
import { Trophy, MapPin, Activity } from 'lucide-react'
import { useTranslation } from "@/app/context/LanguageContext";
import { visitKey, countVisits } from '@/lib/festivals'
import type { Concert } from '@/lib/types'

interface StatsViewProps {
  concerts: Concert[]
}

// Stedsnavn sammenlignes uten hensyn til store/små bokstaver og mellomrom.
const venueKeyOf = (name: string | null) => (name || '').trim().replace(/\s+/g, ' ').toLowerCase()

const getCountryCode = (address: string | null) => {
  if (!address) return null;
  const parts = address.split(',');
  const country = parts[parts.length - 1].trim().toLowerCase();
  const countryMap: { [key: string]: string } = {
    'norway': 'no', 'norge': 'no',
    'sweden': 'se', 'sverige': 'se',
    'denmark': 'dk', 'danmark': 'dk',
    'germany': 'de', 'tyskland': 'de',
    'uk': 'gb', 'united kingdom': 'gb', 'storbritannia': 'gb',
    'usa': 'us', 'united states': 'us',
    'france': 'fr', 'frankrike': 'fr',
    'italy': 'it', 'italia': 'it',
    'spain': 'es', 'spania': 'es',
    'netherlands': 'nl', 'nederland': 'nl'
  };
  return countryMap[country] || null;
};

export default function StatsView({ concerts }: StatsViewProps) {
  const { t } = useTranslation();

  // 1. Logikk for Topp 5 Artister
  const artistCounts = concerts.reduce((acc: any, c) => {
    const name = c.artist_name || t.common.unknown_artist;
    acc[name] = (acc[name] || 0) + 1;
    return acc;
  }, {});

  const topArtists = Object.entries(artistCounts)
    .map(([name, count]) => ({ name, count: count as number }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);

  const maxArtistCount = topArtists[0]?.count || 1;

  // 2. Topp 3 spillesteder, målt i BESØK: en festival+år teller én gang per
  //    sted, uansett hvor mange konserter du så der. Konserter teller som tiebreak.
  const venueMap = new Map<string, { name: string; address: string | null; visits: Set<string>; concerts: number }>();
  for (const c of concerts) {
    const key = venueKeyOf(c.venue_name) || '__unknown__';
    let entry = venueMap.get(key);
    if (!entry) {
      entry = { name: c.venue_name?.trim() || t.common.unknown_venue, address: c.address, visits: new Set(), concerts: 0 };
      venueMap.set(key, entry);
    }
    entry.visits.add(visitKey(c));
    entry.concerts += 1;
  }

  const topVenues = Array.from(venueMap.values())
    .map((v) => ({ name: v.name, address: v.address, count: v.visits.size, concerts: v.concerts }))
    .sort((a, b) => b.count - a.count || b.concerts - a.concerts)
    .slice(0, 3);

  // 3. Konserter og besøk per år
  const yearMap = new Map<number, { concerts: number; visits: Set<string> }>();
  for (const c of concerts) {
    const year = new Date(c.concert_date).getFullYear();
    if (isNaN(year)) continue;
    const entry = yearMap.get(year) ?? { concerts: 0, visits: new Set<string>() };
    entry.concerts += 1;
    entry.visits.add(visitKey(c));
    yearMap.set(year, entry);
  }

  const sortedYears = Array.from(yearMap.entries())
    .map(([year, v]) => ({ year, concerts: v.concerts, visits: v.visits.size }))
    .sort((a, b) => b.year - a.year);

  // 4. Totaler
  const totals = [
    { label: t.stats_view.concerts_total, value: concerts.length },
    { label: t.stats_view.visits_total, value: countVisits(concerts) },
    { label: t.stats_view.festivals_total, value: new Set(concerts.map((c) => c.festival_id).filter(Boolean)).size },
    { label: t.stats_view.unique_venues, value: new Set(concerts.map((c) => venueKeyOf(c.venue_name)).filter(Boolean)).size },
  ];

  return (
    <div className="mt-8 space-y-12 animate-in fade-in slide-in-from-bottom-4 duration-700">

      {/* TOTALER */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {totals.map((item) => (
          <div key={item.label} className="bg-slate-900/40 border border-white/5 p-5 rounded-2xl backdrop-blur-xl shadow-xl text-center">
            <p className="text-3xl font-black italic leading-none text-fuchsia-500 tracking-tighter">{item.value}</p>
            <p className="text-[9px] uppercase font-black text-slate-500 tracking-widest mt-2">{item.label}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        
        {/* HEAVY ROTATION (TOPP ARTISTER) */}
        <div className="md:col-span-2 bg-slate-900/40 border border-white/5 p-8 rounded-3xl backdrop-blur-xl shadow-2xl">
          <div className="flex items-center justify-between mb-8">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-fuchsia-500/20 rounded-lg text-fuchsia-500">
                <Trophy size={20} />
              </div>
              <h3 className="text-sm font-black uppercase tracking-widest text-white italic">
                {t.stats_view.heavy_rotation}
              </h3>
            </div>
          </div>
          
          <div className="space-y-6">
            {topArtists.map((artist, i) => (
              <div key={i} className="group">
                <div className="flex justify-between items-end mb-2 px-1">
                  <span className="text-lg font-black italic uppercase tracking-tighter text-slate-200 group-hover:text-fuchsia-400 transition-colors">
                    {artist.name}
                  </span>
                  <span className="text-xs font-bold text-slate-500">
                    {artist.count} {t.stats_view.gigs_unit}
                  </span>
                </div>
                <div className="h-3 w-full bg-slate-950/50 rounded-full overflow-hidden border border-white/5">
                  <div 
                    className="h-full bg-gradient-to-r from-fuchsia-600 to-fuchsia-400 rounded-full transition-all duration-1000 ease-out shadow-[0_0_15px_rgba(217,70,239,0.3)]"
                    style={{ width: `${(artist.count / maxArtistCount) * 100}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* SECOND HOMES (TOPP STEDER) */}
        <div className="bg-slate-900/40 border border-white/5 p-8 rounded-3xl backdrop-blur-xl shadow-2xl">
          <div className="flex items-center gap-3 mb-8">
            <div className="p-2 bg-fuchsia-500/20 rounded-lg text-fuchsia-500">
              <MapPin size={20} />
            </div>
            <h3 className="text-sm font-black uppercase tracking-widest text-white italic">
              {t.stats_view.second_homes}
            </h3>
          </div>
          
          <div className="space-y-4">
            {topVenues.map((venue, i) => {
              const code = getCountryCode(venue.address);
              return (
                <div key={i} className="flex flex-col p-4 bg-slate-950/40 border border-white/5 rounded-2xl hover:border-fuchsia-500/30 transition-all group">
                    <div className="flex justify-between items-start mb-1">
                      <span className="text-[10px] font-black text-fuchsia-500 uppercase tracking-widest">
                        {venue.count} {t.stats_view.visits}
                      </span>
                      {code && (
                        <img 
                          src={`https://flagcdn.com/w40/${code}.png`} 
                          alt="flag" 
                          className="w-4 h-auto rounded-[1px] opacity-80 group-hover:opacity-100 transition-opacity border border-white/10"
                        />
                      )}
                    </div>
                    <span className="text-sm font-bold text-slate-200 truncate group-hover:text-white transition-colors">
                      {venue.name}
                    </span>
                    {venue.concerts !== venue.count && (
                      <span className="text-[9px] font-bold text-slate-500 uppercase tracking-widest mt-1">
                        {venue.concerts} {t.stats_view.concerts_unit}
                      </span>
                    )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* TIMELINE (KONSERTER PER ÅR) */}
      <div className="bg-slate-900/40 border border-white/5 p-8 rounded-3xl backdrop-blur-xl shadow-2xl">
        <div className="flex items-center gap-3 mb-8">
          <div className="p-2 bg-fuchsia-500/20 rounded-lg text-fuchsia-500">
            <Activity size={20} />
          </div>
          <h3 className="text-sm font-black uppercase tracking-widest text-white italic">
            {t.stats_view.timeline}
          </h3>
        </div>
        
        <div className="flex gap-4 overflow-x-auto pb-4 custom-scrollbar">
          {sortedYears.map(({ year, concerts: count, visits }) => (
            <div key={year} className="flex-shrink-0 flex flex-col items-center bg-slate-950/60 border border-white/5 rounded-2xl p-6 min-w-[100px] hover:border-fuchsia-500/50 transition-all">
              <span className="text-xs font-black text-slate-500 mb-2 uppercase tracking-widest">{year}</span>
              <span className="text-4xl font-black italic text-fuchsia-500 leading-none tracking-tighter">{String(count)}</span>
              <span className="text-[8px] font-bold text-slate-600 mt-2 uppercase">
                {t.stats_view.gigs_unit}
              </span>
              <span className="text-[9px] font-bold text-slate-400 mt-1 uppercase">
                {visits} {t.stats_view.visits_unit}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
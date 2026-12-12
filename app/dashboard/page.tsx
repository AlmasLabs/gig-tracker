'use client'
import { useEffect, useState, useRef, useMemo } from 'react'
import { supabase } from '@/lib/supabaseClient'
import { useRouter } from 'next/navigation'
import { GoogleMap, MarkerF, InfoWindowF, useJsApiLoader } from '@react-google-maps/api'
import { BarChart3, Music, LogOut, ChevronDown, Check, User, MessageSquare, X, Send, Settings, Share2, Copy, Search, Layers, List } from 'lucide-react'
import AddConcertForm from '@/components/Concerts/AddConcertForm'
import TicketCard from '@/components/Concerts/TicketCard'
import ImageModal from '@/components/Concerts/ImageModal'
import StatsView from '@/components/Stats/StatsView'
import FestivalGroupCard from '@/components/Concerts/FestivalGroupCard'
import { fetchConcertsForUser, fetchUserFestivals, groupConcerts, deleteFestivalIfEmpty, type GigListItem } from '@/lib/festivals'
import type { Concert, Festival } from '@/lib/types'
import { useTranslation } from "@/app/context/LanguageContext";

const libraries: ("places")[] = ["places"];

// Gjør tekst sammenlignbar for søk: små bokstaver, ø/æ/å mappes manuelt,
// og andre aksenter fjernes via NFD (Motörhead -> motorhead, Bodø -> bodo).
const normalizeForSearch = (value: string) =>
  value
    .toLowerCase()
    .replace(/ø/g, 'o')
    .replace(/æ/g, 'ae')
    .replace(/å/g, 'a')
    .normalize('NFD')
    .replace(/\p{M}/gu, '');

// Valgt listevisning lagres i localStorage. Listen vises først etter at
// dataene er hentet i nettleseren, så en lat initialisering gir ikke
// hydreringsfeil.
type ViewMode = 'grouped' | 'flat'
const VIEW_MODE_KEY = 'gigs-view-mode'

const readViewMode = (): ViewMode => {
  try {
    if (typeof window !== 'undefined' && window.localStorage.getItem(VIEW_MODE_KEY) === 'flat') return 'flat'
  } catch {
    // localStorage kan være blokkert (privat modus o.l.): bruk standard.
  }
  return 'grouped'
}

const mapOptions = {
  disableDefaultUI: false,
  fullscreenControl: true,
  streetViewControl: true,
  mapTypeControl: false,
  zoomControl: true,
  styles: [
    { "elementType": "geometry", "stylers": [{ "color": "#1e293b" }] },
    { "elementType": "labels.text.fill", "stylers": [{ "color": "#cbd5e1" }] },
    { "elementType": "labels.text.stroke", "stylers": [{ "color": "#0f172a" }] },
    { "featureType": "water", "elementType": "geometry", "stylers": [{ "color": "#0f172a" }] },
    { "featureType": "road", "elementType": "geometry", "stylers": [{ "color": "#334155" }] },
    { "featureType": "road", "elementType": "labels.text.fill", "stylers": [{ "color": "#94a3b8" }] },
    { "featureType": "poi", "stylers": [{ "visibility": "off" }] }
  ]
};

export default function Dashboard() {
  const { t, locale, setLocale } = useTranslation();
  const router = useRouter()
  
  const { isLoaded } = useJsApiLoader({
    id: 'google-map-script',
    googleMapsApiKey: process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY || '',
    libraries: libraries,
  })

  // Kart-referanser og posisjon
  const mapRef = useRef<google.maps.Map | null>(null);
  const [mapCenter, setMapCenter] = useState({ lat: 59.91, lng: 10.75 }); // Standard Oslo

  const [isMapModalOpen, setIsMapModalOpen] = useState(false)
  const [isProfileOpen, setIsProfileOpen] = useState(false)
  const [isFeedbackOpen, setIsFeedbackOpen] = useState(false)
  const [feedbackText, setFeedbackText] = useState('')
  const [isSendingFeedback, setIsSendingFeedback] = useState(false)

  const [username, setUsername] = useState<string | null>(null)
  const [userId, setUserId] = useState<string | null>(null)
  const [concerts, setConcerts] = useState<Concert[]>([])
  const [festivals, setFestivals] = useState<Festival[]>([])
  const [festivalsAvailable, setFestivalsAvailable] = useState(false)
  const [viewMode, setViewModeState] = useState<ViewMode>(readViewMode)
  const [loading, setLoading] = useState(true)
  const [activeTab, setActiveTab] = useState<'list' | 'add' | 'share' | 'stats'>('list')
  const [selectedConcert, setSelectedConcert] = useState<any>(null)
  const [editingConcert, setEditingConcert] = useState<any>(null)
  const [searchQuery, setSearchQuery] = useState('')

  const ADMIN_ID = "909efde9-653a-4fce-a026-10a7a984e109";

  // Henter konserter (med festival hvis tabellen finnes) og egne festivaler.
  const fetchConcerts = async (userId: string) => {
    const { concerts: data, festivalsAvailable: available } = await fetchConcertsForUser(userId)
    if (data) setConcerts(data)
    setFestivalsAvailable(available)
    setFestivals(available ? await fetchUserFestivals(userId) : [])
  }

  const setViewMode = (mode: ViewMode) => {
    setViewModeState(mode)
    try {
      window.localStorage.setItem(VIEW_MODE_KEY, mode)
    } catch {
      // Ignoreres: valget gjelder da bare denne økten.
    }
  }

  const handleDelete = async (id: string | number) => {
    if (!confirm("Slette?")) return
    const festivalId = concerts.find((c) => c.id === id)?.festival_id
    await supabase.from('concerts').delete().eq('id', id)
    await deleteFestivalIfEmpty(festivalId)
    fetchConcerts(userId || "")
  }

  const handleEdit = (concert: Concert) => { setEditingConcert(concert); setActiveTab('add'); }

  useEffect(() => {
    const getInitialData = async () => {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) { router.push('/'); return; }
      
      setUserId(session.user.id);

      const { data: profile } = await supabase
        .from('profiles')
        .select('username, preferred_language')
        .eq('id', session.user.id)
        .maybeSingle()
      
      setUsername(profile?.username || "Ny Bruker")
      if (profile?.preferred_language) setLocale(profile.preferred_language);

      await fetchConcerts(session.user.id)
      setLoading(false)
    }
    getInitialData()
  }, [router, setLocale])

  // Når konserter er lastet, sett senter til nyeste konsert.
  // Skjer når antall konserter eller loading endres, som før. Gjøres under
  // render i stedet for i en effect, slik React anbefaler.
  const centerKey = `${concerts.length}|${loading}`
  const [prevCenterKey, setPrevCenterKey] = useState(centerKey)
  if (centerKey !== prevCenterKey) {
    setPrevCenterKey(centerKey);
    if (concerts.length > 0 && loading === false) {
      setMapCenter({ lat: Number(concerts[0].lat), lng: Number(concerts[0].lng) });
    }
  }

  // Søketekst per konsert: artist, sted, adresse, festival (navn og år),
  // ISO-dato (2010-07-05) og datoen slik den vises på kortet (05. JUL. 2010).
  // Bygges bare når listen endres.
  const searchIndex = useMemo(() => concerts.map((concert) => {
    const rawDate = String(concert.concert_date ?? '')
    const dateObj = new Date(rawDate)
    const shownDate = !isNaN(dateObj.getTime())
      ? dateObj.toLocaleDateString('nb-NO', { day: '2-digit', month: 'short', year: 'numeric' })
      : ''
    const festivalText = concert.festival ? `${concert.festival.name} ${concert.festival.year}` : ''
    const text = [concert.artist_name, concert.venue_name, concert.address, festivalText, rawDate.substring(0, 10), shownDate]
      .filter(Boolean)
      .join(' ')
    return { concert, text: normalizeForSearch(text) }
  }), [concerts])

  // Alle ord i søket må treffe (AND), i hvilket som helst felt. Rekkefølgen beholdes.
  const filteredConcerts = useMemo(() => {
    const terms = normalizeForSearch(searchQuery).split(/\s+/).filter(Boolean)
    if (terms.length === 0) return concerts
    return searchIndex
      .filter(({ text }) => terms.every((term) => text.includes(term)))
      .map(({ concert }) => concert)
  }, [searchQuery, searchIndex, concerts])

  // Gruppert visning krever festivals-tabellen. Uten den vises alltid flat liste.
  const isGrouped = festivalsAvailable && viewMode === 'grouped'
  const listItems = useMemo<GigListItem[]>(
    () => isGrouped
      ? groupConcerts(filteredConcerts)
      : filteredConcerts.map((concert) => ({ kind: 'concert', key: `c:${concert.id}`, concert })),
    [isGrouped, filteredConcerts]
  )
  const isSearching = searchQuery.trim().length > 0

  const handleLogout = async () => {
    if (window.confirm(t.common.logout_confirm)) {
      await supabase.auth.signOut()
      router.push('/')
    }
  }

  const handleShare = async () => {
    if (typeof window === 'undefined') return;
    const shareUrl = `${window.location.origin}/share/${username?.replace(/\s+/g, '-').toLowerCase()}`;
    try {
      if (navigator.share) {
        await navigator.share({
          title: `GIG-TRACKER: ${username}`,
          text: 'Sjekk ut alle konsertene jeg har vært på!',
          url: shareUrl,
        });
      } else {
        await navigator.clipboard.writeText(shareUrl);
        alert(locale === 'no' ? "Lenke kopiert!" : "Link copied!");
      }
    } catch (err) {
      console.log("Kunne ikke dele:", err);
    }
  };

  const submitFeedback = async () => {
    if (!feedbackText.trim()) return;
    setIsSendingFeedback(true);
    try {
      const { error } = await supabase
        .from('feedback')
        .insert([{ 
          user_id: userId, 
          username: username,
          message: feedbackText.trim() 
        }]);

      if (error) throw error;

      await fetch("https://formspree.io/f/mwvwarln", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subject: `GIG-TRACKER: Feedback fra ${username}`,
          user: username,
          message: feedbackText.trim()
        })
      });

      alert(t?.common?.feedback_success || "Takk!");
      setFeedbackText('');
      setIsFeedbackOpen(false);
    } catch (err) {
      alert(t?.common?.feedback_error || "Feil.");
    } finally {
      setIsSendingFeedback(false);
    }
  }

  if (loading || !isLoaded) return (
    <div className="min-h-screen bg-slate-950 flex items-center justify-center text-fuchsia-500 font-black italic animate-pulse uppercase tracking-widest text-sm">
      {t?.common?.loading || "LOADING..."}
    </div>
  )

  return (
    <main className="min-h-screen bg-slate-950 text-white p-4 md:p-6 pb-24 font-sans">
      
      {/* TOPBAR */}
      <div className="max-w-4xl mx-auto flex justify-between items-center mb-10 pt-2">
        <div className="flex flex-col">
          <h1 className="text-2xl font-black italic tracking-tighter uppercase leading-none text-fuchsia-500 cursor-pointer" onClick={() => setActiveTab('list')}>GIG-TRACKER</h1>
          <p className="text-[8px] uppercase tracking-[0.4em] text-slate-600 font-bold mt-1">Live Archive</p>
        </div>

        <div className="relative z-50">
          <button 
            onClick={() => setIsProfileOpen(!isProfileOpen)}
            className="flex items-center gap-3 bg-slate-900 border border-slate-800 p-1.5 pr-4 rounded-full shadow-xl transition-all hover:border-slate-700"
          >
            <div className="w-8 h-8 rounded-full bg-fuchsia-500/10 border border-fuchsia-500/20 flex items-center justify-center text-fuchsia-500">
              <User size={18} />
            </div>
            <p className="text-[10px] font-black uppercase hidden sm:block">{username}</p>
            <ChevronDown size={14} className={`text-slate-500 transition-transform ${isProfileOpen ? 'rotate-180' : ''}`} />
          </button>

          {isProfileOpen && (
            <>
              <div className="fixed inset-0 z-0" onClick={() => setIsProfileOpen(false)} />
              <div className="absolute right-0 mt-3 w-56 bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden z-10 animate-in fade-in zoom-in-95 duration-100">
                <div className="px-4 py-3 border-b border-slate-800 bg-slate-800/30">
                  <p className="text-[9px] font-black text-slate-500 uppercase">{t.common.authenticated}</p>
                  <p className="text-xs font-bold truncate">{username}</p>
                </div>
                <div className="p-1">
                  <button onClick={() => { setLocale('no'); setIsProfileOpen(false); }} className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-[10px] font-bold uppercase ${locale === 'no' ? 'text-fuchsia-500 bg-fuchsia-500/5' : 'text-slate-400 hover:bg-slate-800'}`}>
                    <div className="flex items-center gap-2">
                      <img src="https://flagcdn.com/w20/no.png" className="w-4 h-auto rounded-sm" alt="NO" /> Norsk
                    </div>
                    {locale === 'no' && <Check size={12} />}
                  </button>
                  <button onClick={() => { setLocale('en'); setIsProfileOpen(false); }} className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-[10px] font-bold uppercase ${locale === 'en' ? 'text-fuchsia-500 bg-fuchsia-500/5' : 'text-slate-400 hover:bg-slate-800'}`}>
                    <div className="flex items-center gap-2">
                      <img src="https://flagcdn.com/w20/gb.png" className="w-4 h-auto rounded-sm" alt="EN" /> English
                    </div>
                    {locale === 'en' && <Check size={12} />}
                  </button>
                  <div className="my-1 border-t border-slate-800" />
                  <button onClick={() => { setIsFeedbackOpen(true); setIsProfileOpen(false); }} className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-[10px] font-bold uppercase text-slate-300 hover:bg-slate-800 transition-colors">
                    <MessageSquare size={14} className="text-fuchsia-500" /> {t.common.feedback}
                  </button>
                  {userId === ADMIN_ID && (
                    <button onClick={() => { router.push('/admin/feedback'); setIsProfileOpen(false); }} className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-[10px] font-bold uppercase text-fuchsia-400 hover:bg-fuchsia-500/10 transition-colors">
                      <Settings size={14} /> Admin Panel
                    </button>
                  )}
                  <button onClick={handleLogout} className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-[10px] font-bold uppercase text-red-400 hover:bg-red-500/10">
                    <LogOut size={14} /> {t.common.logout}
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* FEEDBACK MODAL */}
      {isFeedbackOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-slate-950/80 backdrop-blur-sm" onClick={() => setIsFeedbackOpen(false)} />
          <div className="relative w-full max-w-md bg-slate-900 border border-slate-800 rounded-[2rem] p-8 shadow-2xl text-center">
            <button onClick={() => setIsFeedbackOpen(false)} className="absolute right-6 top-6 text-slate-500 hover:text-white transition-colors"><X size={20} /></button>
            <h2 className="text-xl font-black italic uppercase text-fuchsia-500 mb-2 tracking-tighter">{t.common.feedback}</h2>
            <textarea 
              className="w-full h-32 bg-slate-800 border border-slate-700 rounded-2xl p-4 text-sm outline-none focus:border-fuchsia-500 transition-all resize-none mb-6 text-white"
              value={feedbackText}
              onChange={(e) => setFeedbackText(e.target.value)}
            />
            <button onClick={submitFeedback} className="w-full bg-fuchsia-600 p-4 rounded-2xl font-black uppercase text-xs flex items-center justify-center gap-2 text-white">
              {isSendingFeedback ? '...' : <><Send size={14}/> {t?.common?.feedback_send || "SEND"}</>}
            </button>
          </div>
        </div>
      )}

      {/* NAVIGASJON */}
      <div className="max-w-4xl mx-auto grid grid-cols-2 md:grid-cols-4 gap-4 mb-10">
        <NavCard active={activeTab === 'list'} onClick={() => setActiveTab('list')} emoji="🎸" title={t.nav.gigs} sub={t.nav.archive} />
        <NavCard active={activeTab === 'stats'} onClick={() => setActiveTab('stats')} icon={<BarChart3 size={24} />} title={t.nav.stats} sub={t.nav.stats_sub} />
        <NavCard active={activeTab === 'share'} onClick={() => setActiveTab('share')} emoji="🔗" title={t.nav.share} sub={t.nav.share_sub} />
        <NavCard active={activeTab === 'add'} onClick={() => { setEditingConcert(null); setActiveTab('add'); }} emoji="+" title={t.nav.add} sub={t.nav.add_sub} highlight />
      </div>

      <div className="max-w-4xl mx-auto">
        {activeTab === 'list' && (
          <div className="space-y-12 animate-in fade-in duration-500">
            {concerts.length > 0 && (
              <div className="rounded-3xl overflow-hidden border border-slate-800 h-[400px] shadow-2xl relative">
                <GoogleMap
                  mapContainerStyle={{ width: '100%', height: '100%' }}
                  center={mapCenter}
                  zoom={5}
                  options={mapOptions}
                  onLoad={(map) => { mapRef.current = map; }}
                  onDragEnd={() => {
                    if (mapRef.current) {
                      const newCenter = mapRef.current.getCenter();
                      if (newCenter) {
                        setMapCenter({ lat: newCenter.lat(), lng: newCenter.lng() });
                      }
                    }
                  }}
                >
                  {concerts.map(concert => (
                    <MarkerF 
                      key={concert.id} 
                      position={{ lat: Number(concert.lat), lng: Number(concert.lng) }} 
                      onClick={() => {
                        setMapCenter({ lat: Number(concert.lat), lng: Number(concert.lng) });
                        setSelectedConcert(concert);
                      }}
                      icon={{ 
                        path: "M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7z", 
                        fillColor: "#d946ef", fillOpacity: 1, strokeWeight: 2, strokeColor: "#ffffff", scale: 1.5, anchor: new google.maps.Point(12, 22)
                      }}
                    />
                  ))}
                  {selectedConcert && (
                    <InfoWindowF 
                      position={{ lat: Number(selectedConcert.lat), lng: Number(selectedConcert.lng) }} 
                      onCloseClick={() => setSelectedConcert(null)}
                    >
                      <div className="p-2 min-w-[200px] text-slate-900 bg-white">
                        {Array.isArray(selectedConcert.event_img_url) && selectedConcert.event_img_url.length > 0 ? (
                          <div 
                            className="mb-3 rounded-lg overflow-hidden h-32 w-full bg-slate-50 cursor-pointer relative" 
                            onClick={() => setIsMapModalOpen(true)}
                          >
                            <img 
                              src={selectedConcert.event_img_url[0]} 
                              className="w-full h-full object-cover" 
                              alt={selectedConcert.artist_name} 
                            />
                            {selectedConcert.event_img_url.length > 1 && (
                              <div className="absolute top-2 right-2 bg-fuchsia-600 text-white text-[8px] px-1.5 py-0.5 rounded font-black">
                                +{selectedConcert.event_img_url.length - 1}
                              </div>
                            )}
                          </div>
                        ) : (
                          <div className="mb-3 h-32 w-full bg-slate-100 rounded-lg flex items-center justify-center text-slate-300">
                            <Music size={24} />
                          </div>
                        )}
                        
                        <h3 className="font-black uppercase italic text-sm mb-1">{selectedConcert.artist_name}</h3>
                        <p className="text-[10px] font-bold text-fuchsia-600 uppercase">{selectedConcert.venue_name}</p>
                        
                        <p className="text-[9px] text-slate-500 mt-1 font-bold">
                          {new Date(selectedConcert.concert_date).toLocaleDateString('nb-NO', {
                            day: 'numeric',
                            month: 'short',
                            year: 'numeric'
                          })}
                        </p>
                      </div>
                    </InfoWindowF>
                  )}
                </GoogleMap>
              </div>
            )}
            <div className="space-y-6">
            {concerts.length > 0 && (
              <div className="flex items-center gap-4">
                <div className="relative flex-1">
                  <Search size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-fuchsia-500 pointer-events-none" aria-hidden="true" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Escape') setSearchQuery('') }}
                    placeholder={t.nav.search_placeholder}
                    aria-label={t.nav.search_placeholder}
                    className="w-full bg-slate-900 border border-slate-800 rounded-2xl py-3 pl-11 pr-11 text-sm text-white placeholder:text-slate-500 outline-none focus:border-fuchsia-500 transition-all [&::-webkit-search-cancel-button]:appearance-none"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label={t.nav.search_clear}
                      title={t.nav.search_clear}
                      className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded-lg text-slate-500 hover:text-white hover:bg-slate-800 transition-colors"
                    >
                      <X size={16} />
                    </button>
                  )}
                </div>
                {isSearching && (
                  <p className="text-[10px] font-black uppercase tracking-widest text-slate-500 whitespace-nowrap" aria-live="polite">
                    {t.nav.search_count
                      .replace('{count}', String(filteredConcerts.length))
                      .replace('{total}', String(concerts.length))}
                  </p>
                )}
                {festivalsAvailable && (
                  <div role="group" aria-label={t.nav.view_label} className="flex bg-slate-900 border border-slate-800 rounded-2xl p-1 flex-shrink-0">
                    {([['grouped', Layers, t.nav.view_grouped], ['flat', List, t.nav.view_flat]] as const).map(([mode, Icon, label]) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => setViewMode(mode)}
                        aria-pressed={viewMode === mode}
                        title={label}
                        className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-colors ${viewMode === mode ? 'bg-fuchsia-600 text-white' : 'text-slate-500 hover:text-white'}`}
                      >
                        <Icon size={14} aria-hidden="true" />
                        <span className="hidden sm:inline">{label}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
            {concerts.length > 0 && filteredConcerts.length === 0 && (
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-10 text-center">
                <Search size={24} className="mx-auto mb-3 text-slate-600" aria-hidden="true" />
                <p className="text-xs font-bold uppercase tracking-widest text-slate-500">{t.nav.search_no_results}</p>
              </div>
            )}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pb-20">
              {listItems.map((item) => item.kind === 'festival' ? (
                <FestivalGroupCard
                  key={item.key}
                  festival={item.festival}
                  concerts={item.concerts}
                  forceOpen={isSearching}
                  onEdit={handleEdit}
                  onDelete={handleDelete}
                />
              ) : (
                <TicketCard
                  key={item.key}
                  concert={item.concert}
                  onEdit={handleEdit}
                  onDelete={handleDelete}
                />
              ))}
            </div>
            </div>
          </div>
        )}

        {/* DELING VISNING */}
        {activeTab === 'share' && (
          <div className="max-w-xl mx-auto bg-slate-900 p-8 rounded-[2.5rem] border border-white/5 text-center animate-in fade-in zoom-in-95 duration-300">
            <div className="w-16 h-16 bg-fuchsia-500/10 rounded-2xl flex items-center justify-center text-fuchsia-500 mx-auto mb-6">
              <Share2 size={28} />
            </div>
            <h2 className="text-2xl font-black italic uppercase text-white mb-2">{t.nav.share}</h2>
            <p className="text-slate-500 text-xs uppercase tracking-widest font-bold mb-8">{t.nav.share_sub}</p>
            
            <div className="bg-slate-950 p-4 rounded-2xl border border-slate-800 mb-6 group transition-all hover:border-fuchsia-500/30">
              <p className="text-[10px] text-slate-500 uppercase font-black mb-1 text-left ml-1">Profil-link</p>
              <div className="flex items-center justify-between gap-3">
                <code className="text-xs text-fuchsia-400 font-mono truncate">
                  {typeof window !== 'undefined' ? `${window.location.origin}/share/${username?.replace(/\s+/g, '-').toLowerCase()}` : ''}
                </code>
                <Copy size={14} className="text-slate-600 cursor-pointer hover:text-white" onClick={() => {
                  if (typeof window !== 'undefined') {
                    const url = `${window.location.origin}/share/${username?.replace(/\s+/g, '-').toLowerCase()}`;
                    navigator.clipboard.writeText(url);
                    alert(locale === 'no' ? "Kopiert!" : "Copied!");
                  }
                }} />
              </div>
            </div>

            <button
              onClick={handleShare}
              className="w-full bg-fuchsia-600 hover:bg-fuchsia-500 text-white font-black uppercase p-5 rounded-2xl transition-all shadow-lg shadow-fuchsia-500/20 active:scale-95 flex items-center justify-center gap-3"
            >
              <Check size={18} />
              {locale === 'no' ? 'Del eller kopier' : 'Share or Copy'}
            </button>
          </div>
        )}

        {activeTab === 'stats' && <StatsView concerts={concerts} />}
        {activeTab === 'add' && (
          <AddConcertForm
            key={editingConcert?.id ?? 'new'}
            initialData={editingConcert}
            festivals={festivals}
            festivalsAvailable={festivalsAvailable}
            onAdded={async () => {
              const { data: { session } } = await supabase.auth.getSession();
              if (session) await fetchConcerts(session.user.id);
              setEditingConcert(null); setActiveTab('list');
            }} 
          />
        )}
      </div>

      {isMapModalOpen && selectedConcert && (
        <ImageModal 
          images={Array.isArray(selectedConcert.event_img_url) ? selectedConcert.event_img_url : []} 
          onClose={() => setIsMapModalOpen(false)} 
          title={selectedConcert.artist_name} venue={selectedConcert.venue_name} date={selectedConcert.concert_date} 
        />
      )}
    </main>
  )
}

function NavCard({ active, onClick, emoji, icon, title, sub, highlight }: any) {
  return (
    <div onClick={onClick} className={`p-6 bg-slate-900 rounded-2xl border transition-all cursor-pointer ${active ? 'border-fuchsia-500 shadow-[0_0_20px_rgba(217,70,239,0.1)]' : 'border-slate-800 hover:border-slate-600'}`}>
      <div className={`text-2xl mb-3 ${highlight && !active ? 'text-fuchsia-500' : 'text-white'}`}>{emoji || icon}</div>
      <h3 className={`font-black uppercase tracking-tight mb-1 text-[11px] ${highlight && !active ? 'text-fuchsia-500' : 'text-white'}`}>{title}</h3>
      <p className={`text-[9px] uppercase font-bold tracking-widest ${highlight && !active ? 'text-fuchsia-500/50' : 'text-slate-500'}`}>{sub}</p>
    </div>
  )
}
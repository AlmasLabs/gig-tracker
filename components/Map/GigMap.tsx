'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import { GoogleMap, MarkerF, InfoWindowF, GoogleMarkerClusterer } from '@react-google-maps/api'
import type { Cluster, Renderer } from '@googlemaps/markerclusterer'
import { ChevronDown, Music, Tent } from 'lucide-react'
import ImageModal from '@/components/Concerts/ImageModal'
import { useTranslation } from '@/app/context/LanguageContext'
import { groupConcerts } from '@/lib/festivals'
import type { Concert } from '@/lib/types'

const PIN_PATH = 'M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7z'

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

// Én pin per koordinat (avrundet til 5 desimaler, ca. 1 m).
interface Location {
  key: string
  position: google.maps.LatLngLiteral
  concerts: Concert[]
}

const groupByLocation = (concerts: Concert[]): Location[] => {
  const map = new Map<string, Location>()
  for (const concert of concerts) {
    const lat = Number(concert.lat)
    const lng = Number(concert.lng)
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue
    const key = `${lat.toFixed(5)},${lng.toFixed(5)}`
    let location = map.get(key)
    if (!location) {
      location = { key, position: { lat: Number(lat.toFixed(5)), lng: Number(lng.toFixed(5)) }, concerts: [] }
      map.set(key, location)
    }
    location.concerts.push(concert)
  }
  return Array.from(map.values())
}

// Antall konserter lagres på markøren som en MVC-egenskap ("concertCount").
// MarkerF sender options rett til new google.maps.Marker(...), som setter
// ukjente nøkler med set(), slik at rendereren kan summere dem.
const COUNT_PROP = 'concertCount'
const countOf = (marker: unknown) => {
  const value = (marker as google.maps.MVCObject).get?.(COUNT_PROP)
  return typeof value === 'number' && value > 0 ? value : 1
}

const formatDate = (value: string) => {
  const d = new Date(value)
  return isNaN(d.getTime())
    ? ''
    : d.toLocaleDateString('nb-NO', { day: '2-digit', month: 'short', year: 'numeric' })
}

const imagesOf = (concert: Concert) => (Array.isArray(concert.event_img_url) ? concert.event_img_url : [])

interface GigMapProps {
  // Konsertene som skal vises (følger søket i listen).
  concerts: Concert[]
  // Kartet sentreres på nytt bare når denne endres (antall konserter totalt),
  // ikke for hvert tastetrykk i søket.
  recenterKey: number
}

export default function GigMap({ concerts, recenterKey }: GigMapProps) {
  const { t } = useTranslation()
  const mapRef = useRef<google.maps.Map | null>(null)

  // Senter på nyeste konsert; flyttes når antall konserter totalt endres (som før).
  const newestCenter = () => ({ lat: Number(concerts[0]?.lat) || 59.91, lng: Number(concerts[0]?.lng) || 10.75 })
  const [mapCenter, setMapCenter] = useState(newestCenter)
  const [prevRecenterKey, setPrevRecenterKey] = useState(recenterKey)
  if (recenterKey !== prevRecenterKey) {
    setPrevRecenterKey(recenterKey)
    setMapCenter(newestCenter())
  }

  const [selectedKey, setSelectedKey] = useState<string | null>(null)
  const [openFestivals, setOpenFestivals] = useState<Set<string>>(new Set())
  const [modalConcert, setModalConcert] = useState<Concert | null>(null)

  const locations = useMemo(() => groupByLocation(concerts), [concerts])
  const selected = locations.find((l) => l.key === selectedKey) ?? null
  const selectedItems = useMemo(() => (selected ? groupConcerts(selected.concerts) : []), [selected])

  const countText = (count: number) =>
    count === 1 ? t.nav.festival_concerts_one : t.nav.festival_concerts.replace('{count}', String(count))

  // Rendereren leses bare én gang (når klyngeren lages), så tekst hentes via ref.
  const clusterTitleRef = useRef<(count: number) => string>(() => '')
  useEffect(() => {
    clusterTitleRef.current = (count) => t.map.cluster_title.replace('{count}', String(count))
  }, [t])

  const clustererOptions = useMemo(() => {
    const renderer: Renderer = {
      render: ({ markers = [], position }: Cluster) => {
        const total = markers.reduce((sum, m) => sum + countOf(m), 0)
        return new google.maps.Marker({
          position,
          title: clusterTitleRef.current(total),
          zIndex: Number(google.maps.Marker.MAX_ZINDEX) + total,
          label: { text: String(total), color: '#ffffff', fontSize: '12px', fontWeight: '900' },
          icon: {
            path: google.maps.SymbolPath.CIRCLE,
            scale: 16 + Math.min(12, Math.log2(total) * 2),
            fillColor: '#c026d3',
            fillOpacity: 0.9,
            strokeColor: '#ffffff',
            strokeWeight: 2,
          },
        })
      },
    }
    // onClusterClick utelates: standardhandlingen zoomer inn på klyngen.
    return { renderer }
  }, [])

  const selectLocation = (location: Location) => {
    setMapCenter(location.position)
    setSelectedKey(location.key)
    setOpenFestivals(new Set())
  }

  const toggleFestival = (key: string) => {
    setOpenFestivals((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  const concertRow = (concert: Concert, showVenue: boolean) => {
    const images = imagesOf(concert)
    return (
      <li key={concert.id}>
        <button
          type="button"
          onClick={() => setModalConcert(concert)}
          title={t.map.open_concert}
          className="w-full flex items-center gap-2 p-1.5 rounded-lg hover:bg-fuchsia-50 text-left"
        >
          {images.length > 0 ? (
            <img src={images[0]} alt="" className="w-8 h-8 rounded object-cover flex-shrink-0" />
          ) : (
            <span className="w-8 h-8 rounded bg-slate-100 flex items-center justify-center text-slate-300 flex-shrink-0">
              <Music size={14} aria-hidden="true" />
            </span>
          )}
          <span className="min-w-0">
            <span className="block font-black uppercase italic text-[11px] leading-tight truncate">{concert.artist_name}</span>
            <span className="block text-[9px] text-slate-500 font-bold truncate">
              {formatDate(concert.concert_date)}{showVenue && concert.venue_name ? ` · ${concert.venue_name}` : ''}
            </span>
          </span>
        </button>
      </li>
    )
  }

  return (
    <>
      <GoogleMap
        mapContainerStyle={{ width: '100%', height: '100%' }}
        center={mapCenter}
        zoom={5}
        options={mapOptions}
        onLoad={(map) => { mapRef.current = map }}
        onDragEnd={() => {
          const c = mapRef.current?.getCenter()
          if (c) setMapCenter({ lat: c.lat(), lng: c.lng() })
        }}
      >
        <GoogleMarkerClusterer options={clustererOptions}>
          {(clusterer) => (
            <>
              {locations.map((location) => {
                const count = location.concerts.length
                return (
                  <MarkerF
                    // MarkerF lager markøren én gang og fjerner den fra klyngeren
                    // ved unmount, så re-render gir ikke doble pinner. Nøkkelen tar
                    // med antallet, slik at markøren lages på nytt (og klyngetallet
                    // oppdateres) når søket endrer antallet på et sted.
                    key={`${location.key}:${count}`}
                    position={location.position}
                    clusterer={clusterer}
                    options={{ [COUNT_PROP]: count } as google.maps.MarkerOptions}
                    title={countText(count)}
                    onClick={() => selectLocation(location)}
                    label={count > 1 ? { text: String(count), color: '#ffffff', fontSize: '10px', fontWeight: '900' } : undefined}
                    icon={{
                      path: PIN_PATH,
                      fillColor: '#d946ef',
                      fillOpacity: 1,
                      strokeWeight: 2,
                      strokeColor: '#ffffff',
                      scale: count > 1 ? 1.8 : 1.5,
                      anchor: new google.maps.Point(12, 22),
                      labelOrigin: new google.maps.Point(12, 9),
                    }}
                  />
                )
              })}
            </>
          )}
        </GoogleMarkerClusterer>

        {selected && (
          <InfoWindowF position={selected.position} onCloseClick={() => setSelectedKey(null)}>
            <div className="p-1 w-[260px] max-h-[300px] overflow-y-auto text-slate-900 bg-white font-sans">
              <p className="text-[10px] font-black uppercase text-fuchsia-600 mb-2 tracking-widest">
                {countText(selected.concerts.length)}
              </p>
              <ul className="space-y-1">
                {selectedItems.map((item) => item.kind === 'festival' ? (
                  <li key={item.key} className="border border-slate-200 rounded-lg">
                    <button
                      type="button"
                      onClick={() => toggleFestival(item.key)}
                      aria-expanded={openFestivals.has(item.key)}
                      className="w-full flex items-center gap-2 p-2 text-left hover:bg-fuchsia-50 rounded-lg"
                    >
                      <Tent size={14} className="text-fuchsia-600 flex-shrink-0" aria-hidden="true" />
                      <span className="min-w-0 flex-1">
                        <span className="block font-black uppercase italic text-[11px] leading-tight truncate">
                          {item.festival.name} {item.festival.year}
                        </span>
                        <span className="block text-[9px] text-slate-500 font-bold">{countText(item.concerts.length)}</span>
                      </span>
                      <ChevronDown size={14} className={`text-slate-400 transition-transform ${openFestivals.has(item.key) ? 'rotate-180' : ''}`} aria-hidden="true" />
                    </button>
                    {openFestivals.has(item.key) && (
                      <ul className="px-1 pb-1">
                        {item.concerts.map((c) => concertRow(c, false))}
                      </ul>
                    )}
                  </li>
                ) : concertRow(item.concert, true))}
              </ul>
            </div>
          </InfoWindowF>
        )}
      </GoogleMap>

      {modalConcert && (
        <ImageModal
          images={imagesOf(modalConcert)}
          onClose={() => setModalConcert(null)}
          title={modalConcert.artist_name ?? undefined}
          venue={modalConcert.venue_name ?? undefined}
          date={modalConcert.concert_date}
        />
      )}
    </>
  )
}

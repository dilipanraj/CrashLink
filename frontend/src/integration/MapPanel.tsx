/// <reference types="google.maps" />
import { useState, useRef, useEffect, useCallback } from 'react'
import {
  MapContainer,
  TileLayer,
  Circle,
  CircleMarker,
  Popup,
  useMap,
  useMapEvents,
} from 'react-leaflet'
import { latLngBounds } from 'leaflet'
import { HeatmapLayer } from '../components/MapView'
import type { Point } from '../services/api/types'
import { connectMaps, type Maps } from './googleMaps'
import { valid, type Fix } from './location'
import { useGeolocation } from '../hooks/useGeolocation'

export type Pin = Point & {
  id?: string
  selected?: boolean
  label: string
  kind?: 'hospital' | 'ambulance' | 'user'
  accuracy?: number
  weight?: number
}
type View = {
  onSelect?: (id: string) => void
  location?: ReturnType<typeof useGeolocation>
  pins: Pin[]
  pick?: (p: Point) => void
}
const center = { lat: 13.04, lng: 80.2 }
const coords = (p: Point) => ({ lat: p.latitude, lng: p.longitude })
const color = (p: Pin) =>
  p.kind === 'user'
    ? '#2563eb'
    : p.kind === 'ambulance'
      ? '#d97706'
      : p.kind === 'hospital'
        ? '#059669'
        : '#dc2626'
const modes = ['roadmap', 'satellite', 'hybrid'] as const
type Mode = (typeof modes)[number]
function Fit({ pins, pick }: View) {
  const map = useMap()
  useMapEvents({
    click: (e) => {
      const ll = e.latlng.wrap()
      pick?.({ latitude: ll.lat, longitude: ll.lng })
    },
  })
  const me = pins.find((p) => p.kind === 'user') || pins.find((p) => p.selected)
  const bounds = JSON.stringify(
    (me ? [me] : pins).map((p) => [p.latitude, p.longitude]),
  )
  useEffect(() => {
    if (bounds !== '[]')
      map.fitBounds(latLngBounds(JSON.parse(bounds)), {
        padding: [28, 28],
        maxZoom: 16,
      })
  }, [bounds, map])
  return null
}
function Leaflet({ pins, pick, onSelect }: View) {
  const heat = pins
    .filter((p) => p.weight !== undefined)
    .map((p) => ({ ...p, weight: p.weight! }))
  return (
    <MapContainer
      className="h-80 rounded-xl"
      center={center}
      zoom={11}
      zoomControl
    >
      <TileLayer
        attribution="© OpenStreetMap contributors"
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <Fit pins={pins} pick={pick} />
      {!!heat.length && <HeatmapLayer hotspots={heat} />}
      {pins
        .filter((p) => p.weight === undefined)
        .map((p, i) => (
          <CircleMarker
            key={i}
            center={coords(p)}
            eventHandlers={{ click: () => p.id && onSelect?.(p.id) }}
            radius={p.selected ? 12 : 9}
            pathOptions={{ color: color(p), fillOpacity: 0.8 }}
          >
            <Popup>{p.label}</Popup>
          </CircleMarker>
        ))}
      {pins.map(
        (p, i) =>
          p.accuracy != null && (
            <Circle
              key={'accuracy' + i}
              center={coords(p)}
              radius={p.accuracy}
              pathOptions={{ color: '#2563eb', weight: 1, fillOpacity: 0.12 }}
            />
          ),
      )}
    </MapContainer>
  )
}
function Google({
  maps,
  pins,
  pick,
  mode,
  onSelect,
  fail,
}: View & { maps: Maps; mode: Mode; fail: () => void }) {
  const host = useRef<HTMLDivElement>(null)
  const map = useRef<google.maps.Map | null>(null)
  const click = useRef(pick)
  useEffect(() => {
    click.current = pick
  }, [pick])
  useEffect(() => {
    const el = host.current!
    try {
      const instance = new maps.Map(el, {
        center,
        zoom: 11,
        zoomControl: true,
        mapTypeControl: false,
        streetViewControl: false,
        mapId: 'DEMO_MAP_ID',
      })
      map.current = instance
      const listener = instance.addListener(
        'click',
        (e: google.maps.MapMouseEvent) => {
          if (e.latLng)
            click.current?.({
              latitude: e.latLng.lat(),
              longitude: e.latLng.lng(),
            })
        },
      )
      return () => {
        listener.remove()
        map.current = null
        el.replaceChildren()
      }
    } catch {
      fail()
    }
  }, [maps, fail])
  useEffect(() => {
    map.current?.setMapTypeId(mode)
  }, [mode])
  const serialized = JSON.stringify(pins)
  useEffect(() => {
    const instance = map.current
    if (!instance) return
    const visible: Pin[] = JSON.parse(serialized)
    const clean: (() => void)[] = []
    try {
      for (const p of visible) {
        const position = coords(p)
        if (!p.weight) {
          const marker = new maps.Marker({
            map: instance,
            position,
            title: p.label,
          })
          const dot = document.createElement('span')
          dot.style.cssText =
            'display:block;width:22px;height:22px;border-radius:50%;border:3px solid white;box-shadow:0 1px 6px #333;background:' +
            color(p)
          marker.append(dot)
          const id = p.id
          if (id && onSelect) {
            const listener = marker.addListener('click', () => onSelect(id))
            clean.push(() => listener.remove())
          }
          clean.push(() => {
            marker.map = null
          })
        }
        if (p.accuracy != null || p.weight) {
          const circle = new maps.Circle({
            map: instance,
            center: position,
            radius: p.weight ? 100 * Math.sqrt(p.weight) : p.accuracy,
            strokeWeight: 1,
            strokeColor: color(p),
            fillColor: color(p),
            fillOpacity: p.weight ? 0.45 : 0.14,
            clickable: false,
          })
          clean.push(() => circle.setMap(null))
        }
      }
      const me =
        visible.find((p) => p.kind === 'user') ||
        visible.find((p) => p.selected)
      if (me || visible.length === 1) {
        instance.setCenter(coords(me || visible[0]))
        instance.setZoom(16)
      } else if (visible.length) {
        const bounds = latLngBounds(
          visible.map((p) => [p.latitude, p.longitude]),
        )
        instance.fitBounds(
          {
            north: bounds.getNorth(),
            south: bounds.getSouth(),
            west: bounds.getWest(),
            east: bounds.getEast(),
          },
          32,
        )
      }
    } catch {
      fail()
    }
    return () => clean.forEach((fn) => fn())
  }, [serialized, maps, fail, onSelect])
  return <div ref={host} className="h-80 rounded-xl" aria-label="Google Maps" />
}
export function FixDetails({ fix }: { fix: Fix }) {
  return (
    <p>
      {fix.latitude.toFixed(6)}, {fix.longitude.toFixed(6)} ·{' '}
      {fix.accuracy == null
        ? 'Accuracy unavailable'
        : 'Device accuracy estimate ±' + fix.accuracy + ' m'}{' '}
      ·{' '}
      <time dateTime={fix.location_updated_at}>
        {new Date(fix.location_updated_at).toLocaleString()}
      </time>
    </p>
  )
}
export function MapPanel({ pins, pick, location, onSelect }: View) {
  const key = import.meta.env.VITE_GOOGLE_MAPS_API_KEY?.trim()
  const [maps, setMaps] = useState<Maps>()
  const [failed, setFailed] = useState(false)
  const [leaflet, setLeaflet] = useState(false)
  const [mode, setMode] = useState<Mode>('roadmap')
  const local = useGeolocation()
  const { fix, status, stale, locate } = location ?? local
  const fail = useCallback(() => {
    setFailed(true)
    setMaps(undefined)
  }, [])
  const visible = pins
    .filter(valid)
    .map(
      ({
        latitude,
        longitude,
        label,
        kind,
        accuracy,
        weight,
        id,
        selected,
      }) => ({
        id,
        selected,
        latitude,
        longitude,
        label,
        kind,
        accuracy,
        weight,
      }),
    )
  const show = !!visible.length || !!pick || !!location
  useEffect(() => {
    if (show && key) return connectMaps(key, setMaps, fail)
  }, [show, key, fail])
  if (!show) return null
  const all: Pin[] =
    fix && !stale
      ? [...visible, { ...fix, label: 'You', kind: 'user' }]
      : visible
  const active = maps && !leaflet
  return (
    <div className="space-y-2">
      <div className="row flex flex-wrap items-center gap-2 text-sm [&>button]:rounded-lg [&>button]:bg-blue-600 [&>button]:px-3 [&>button]:py-2 [&>button]:text-white [&>select]:rounded-lg [&>select]:bg-slate-800 [&>select]:p-2 [&>select]:text-white">
        {maps && (
          <button type="button" onClick={() => setLeaflet(!leaflet)}>
            {leaflet ? 'Google Maps' : 'Leaflet'}
          </button>
        )}
        {active && (
          <select
            aria-label="Map mode"
            value={mode}
            onChange={(e) => setMode(e.target.value as Mode)}
          >
            {modes.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        )}
        {!pick && (
          <button
            type="button"
            disabled={status === 'Locating…'}
            onClick={locate}
          >
            Locate Me
          </button>
        )}
        {!active && (
          <small>{failed ? 'Google Maps unavailable · ' : ''}Leaflet</small>
        )}
      </div>
      {status && <p role="status">{status}</p>}
      {stale && <p role="alert">Stale position. Locate again.</p>}
      {fix && <FixDetails fix={fix} />}
      {active ? (
        <Google
          onSelect={onSelect}
          maps={maps}
          mode={mode}
          pins={all}
          pick={pick}
          fail={fail}
        />
      ) : (
        <Leaflet onSelect={onSelect} pins={all} pick={pick} />
      )}
    </div>
  )
}

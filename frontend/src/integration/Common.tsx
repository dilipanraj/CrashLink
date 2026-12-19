import { useState, useEffect, useRef } from 'react'
import {
  MapContainer,
  TileLayer,
  CircleMarker,
  Popup,
  useMap,
  useMapEvents,
} from 'react-leaflet'
import { latLngBounds } from 'leaflet'
import type { Point, Location, Language } from '../services/api/types'
import { useAccount } from './session'
import { useAction, useRead, gps } from './hooks'
import { isAxiosError } from 'axios'

export function Feedback({
  state,
}: {
  state: { isPending: boolean; isError: boolean; error?: unknown }
}) {
  const code = isAxiosError(state.error)
    ? state.error.response?.data?.error_code
    : null
  return state.isError ? (
    <p role="alert">
      {code === 'AMBULANCE_UNAVAILABLE'
        ? 'No eligible ambulance available.'
        : code === 'HANDOVER_REQUIRED'
          ? 'Hospital must confirm arrival first.'
          : code === 'ACCEPTED_HOSPITAL_REQUIRED'
            ? 'Awaiting hospital acceptance.'
            : 'Request unavailable. Check access and connection, then retry.'}
    </p>
  ) : state.isPending ? (
    <p role="status">Waiting for server…</p>
  ) : null
}
export function Action({
  run,
  children,
  disabled = false,
  danger = false,
}: {
  run: () => Promise<unknown>
  children: React.ReactNode
  disabled?: boolean
  danger?: boolean
}) {
  const job = useAction()
  return (
    <span>
      <button
        type="button"
        className={danger ? 'danger' : ''}
        disabled={disabled || job.isPending}
        onClick={() => job.mutate(run)}
      >
        {children}
      </button>
      <Feedback state={job} />
    </span>
  )
}
type Pin = Point & { label: string; weight?: number }
function Fit({ pins, pick }: { pins: Pin[]; pick?: (p: Point) => void }) {
  const map = useMap()
  useMapEvents({
    click: (e) => pick?.({ latitude: e.latlng.lat, longitude: e.latlng.lng }),
  })
  const bounds = JSON.stringify(pins.map((p) => [p.latitude, p.longitude]))
  useEffect(() => {
    if (bounds !== '[]')
      map.fitBounds(latLngBounds(JSON.parse(bounds)), {
        padding: [30, 30],
        maxZoom: 15,
      })
  }, [bounds, map])
  return null
}
export function MapPanel({
  pins,
  pick,
}: {
  pins: Pin[]
  pick?: (p: Point) => void
}) {
  const valid = pins.filter(
    (p) =>
      Number.isFinite(p.latitude) &&
      Number.isFinite(p.longitude) &&
      Math.abs(p.latitude) <= 90 &&
      Math.abs(p.longitude) <= 180,
  )
  if (!valid.length && !pick) return null
  return (
    <MapContainer className="h-80 rounded-xl" center={[13.04, 80.2]} zoom={11}>
      <TileLayer
        attribution="© OpenStreetMap contributors"
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <Fit pins={valid} pick={pick} />
      {valid.map((p, i) => (
        <CircleMarker
          key={i}
          center={[p.latitude, p.longitude]}
          radius={p.weight ? Math.min(35, 5 + 4 * Math.sqrt(p.weight)) : 9}
          pathOptions={{
            color: p.weight || i === 0 ? '#dc2626' : '#2563eb',
            fillOpacity: 0.55,
          }}
        >
          <Popup>{p.label}</Popup>
        </CircleMarker>
      ))}
    </MapContainer>
  )
}
export function Share({ send }: { send: (loc: Location) => Promise<unknown> }) {
  const [on, set] = useState(false)
  const [note, noteSet] = useState('')
  const callback = useRef(send)
  useEffect(() => {
    callback.current = send
  }, [send])
  useEffect(() => {
    if (!on) return
    let stopped = false,
      busy = false
    async function tick() {
      if (stopped || busy || document.visibilityState === 'hidden') return
      busy = true
      try {
        const fix = await gps()
        if (stopped || document.hidden) return
        await callback.current(fix)
        if (!stopped) noteSet('Last shared ' + new Date().toLocaleTimeString())
      } catch {
        if (!stopped) {
          noteSet('Location not shared. Check GPS permission and connection.')
          set(false)
        }
      } finally {
        busy = false
      }
    }
    void tick()
    const timer = setInterval(tick, 8000)
    return () => {
      stopped = true
      clearInterval(timer)
    }
  }, [on])
  return (
    <div className="row">
      <button onClick={() => set(!on)}>
        {on ? 'Stop sharing' : 'Share foreground GPS'}
      </button>
      <small>{note}</small>
    </div>
  )
}
export function Advisory({ id, active }: { id: string; active: boolean }) {
  const { api, user } = useAccount()
  const [lang, set] = useState<Language>(user.preferred_language || 'en')
  const query = useRead(['ai', id], () => api.assessment(id))
  const a = query.data
  return (
    <section className="panel">
      <h2>Gemini · advisory only</h2>
      {query.isPending ? (
        <p>Loading assessment…</p>
      ) : !a || a.incident_id !== id || a.status === 'FAILED' ? (
        <p>Assessment unavailable</p>
      ) : (
        <>
          <div className="row">
            <strong>
              {a.status} · {a.urgency_level}
            </strong>
            <select
              aria-label="Summary language"
              value={lang}
              onChange={(e) => set(e.target.value as Language)}
            >
              <option value="en">English</option>
              <option value="ta">தமிழ்</option>
              <option value="hi">हिन्दी</option>
            </select>
          </div>
          <p>{a.translated_summary?.[lang] || a.incident_summary}</p>
          <p>
            Suggested capabilities ·{' '}
            {a.suggested_capabilities.join(', ') || 'None supplied'}
          </p>
          <p>{a.uncertainty_notes}</p>
          <small>
            {a.model_name} · {new Date(a.created_at).toLocaleString()}
          </small>
        </>
      )}
      {active && <Action run={() => api.assess(id)}>Request assessment</Action>}
    </section>
  )
}
export function Tracking({
  id,
  driver = false,
}: {
  id: string
  driver?: boolean
}) {
  const { api } = useAccount()
  const query = useRead(['tracking', id], () => api.detail(id))
  const d = query.data
  const pins: Pin[] = []
  if (d?.incident_location)
    pins.push({ ...d.incident_location, label: 'Incident' })
  if (d?.ambulance_location && !d.stale)
    pins.push({ ...d.ambulance_location, label: 'Ambulance' })
  if (d?.destination) pins.push({ ...d.destination, label: d.destination.name })
  return (
    <section className="item">
      <Feedback state={query} />
      {d && (
        <>
          <h3>Ambulance · {d.status}</h3>
          {d.estimated_arrival_minutes != null && (
            <p>
              Approximate ETA at assignment · {d.estimated_arrival_minutes} min
              · {d.estimated_distance_km} km straight-line
            </p>
          )}
          {d.stale && <p role="alert">Stale GPS · tracking paused</p>}
          {d.location_updated_at && (
            <p>
              Last fix {new Date(d.location_updated_at).toLocaleTimeString()}
            </p>
          )}
          {d.destination && <p>Demo hospital · {d.destination.name}</p>}
          <MapPanel pins={pins} />
          {driver &&
            pins
              .filter((p) => p.label !== 'Ambulance')
              .map((p) => (
                <p key={p.label}>
                  {p.label} · {p.latitude}, {p.longitude}
                </p>
              ))}
        </>
      )}
    </section>
  )
}

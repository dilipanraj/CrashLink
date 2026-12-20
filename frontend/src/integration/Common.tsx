import { Heading } from '../components/Workspace'
import { Sparkles } from 'lucide-react'
import { useState, useEffect, useRef } from 'react'
import { MapPanel, type Pin } from './MapPanel'
export { MapPanel }
import { watchForeground } from './location'
import type { Location, Language } from '../services/api/types'
import { useAccount } from './session'
import { useAction, useRead, useStale } from './hooks'
import { isAxiosError } from 'axios'
import { coordinatePair } from '../services/api/compatibility'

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
            : code === 'LOCATION_REQUIRED'
              ? 'Awaiting confirmed incident coordinates.'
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
export function Share({ send }: { send: (loc: Location) => Promise<unknown> }) {
  const [on, set] = useState(false)
  const [note, noteSet] = useState('')
  const callback = useRef(send)
  useEffect(() => {
    callback.current = send
  }, [send])
  useEffect(() => {
    if (!on) return
    return watchForeground(
      (loc) => callback.current(loc),
      noteSet,
      () => set(false),
    )
  }, [on])
  return (
    <div className="row">
      <button
        onClick={() => {
          noteSet('')
          set(!on)
        }}
      >
        {on ? 'Stop sharing' : 'Share foreground GPS'}
      </button>
      <small role="status">{note}</small>
      <small>Only while this page is open and visible.</small>
    </div>
  )
}
export function Advisory({ id, active }: { id: string; active: boolean }) {
  const { api, user } = useAccount()
  const [lang, set] = useState<Language>(user.preferred_language || 'en')
  const query = useRead(['ai', id], () => api.assessment(id))
  const a = query.data
  return (
    <section className="panel ai">
      <Heading icon={Sparkles}>Gemini · advisory only</Heading>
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
  const expired = useStale(d?.location_updated_at)
  const pins: Pin[] = []
  const scene = coordinatePair(d?.incident_location)
  if (scene) pins.push({ ...scene, label: 'Incident' })
  if (d?.ambulance_location && !d.stale && !expired)
    pins.push({
      ...d.ambulance_location,
      label: 'Ambulance',
      kind: 'ambulance',
    })
  if (d?.destination)
    pins.push({ ...d.destination, label: d.destination.name, kind: 'hospital' })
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
          {(d.stale || expired) && (
            <p role="alert">Stale GPS · tracking paused</p>
          )}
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

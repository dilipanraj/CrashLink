import { Badge } from '../components/Workspace'
import { useRef, useState } from 'react'
import { useAccount, useIncidentSubscription } from './session'
import { useRead, useAction, useHistory } from './hooks'
import { Action, Advisory, Feedback, MapPanel, Tracking } from './Common'

import { confirmedIncident, incidentPoint } from '../services/api/compatibility'

function Coordinate({
  id,
  dispatch,
  ready,
}: {
  id: string
  dispatch?: string
  ready: boolean
}) {
  const { api } = useAccount()
  const nearby = useRead(['nearby', id], () => api.nearbyUnits(id), ready)
  const hospitals = useRead(['hospitals', id], () => api.hospitals(id), ready)
  const timeline = useRead(['timeline', id], () => api.timeline(id))
  const [chosen, choose] = useState('')
  const [assigned, assign] = useState<string>()
  const key = useRef('')
  const job = useAction()
  const current =
    assigned ||
    dispatch ||
    timeline.data?.findLast((e) => e.metadata?.dispatch_id)?.metadata
      ?.dispatch_id
  return (
    <div className="space-y-4">
      <section className="panel">
        <h2>Coordinate demo response</h2>
        {ready ? (
          <Feedback state={nearby} />
        ) : (
          <p>
            Responder matching and ambulance dispatch are awaiting confirmed
            coordinates.
          </p>
        )}
        <div className="row">
          <select
            aria-label="Ambulance"
            disabled={!ready}
            value={chosen}
            onChange={(e) => {
              choose(e.target.value)
              key.current = ''
            }}
          >
            <option value="">Nearest eligible unit</option>
            {nearby.data?.map((u) => (
              <option key={u.ambulance_id} value={u.ambulance_id}>
                {u.ambulance_id.slice(0, 8)} · {u.estimated_distance_km} km
                straight-line
              </option>
            ))}
          </select>
          <button
            disabled={!ready || job.isPending}
            onClick={() =>
              job.mutate(async () => {
                key.current ||= crypto.randomUUID()
                const d = await api.dispatch(
                  id,
                  key.current,
                  chosen || undefined,
                )
                assign(d.id)
                key.current = ''
              })
            }
          >
            Request dispatch
          </button>
        </div>
        <Feedback state={job} />
        {current && (
          <>
            <Tracking id={current} />
            <Action danger run={() => api.dispatchStatus(current, 'CANCELLED')}>
              Cancel assignment
            </Action>
          </>
        )}
        <h3>Demo hospital matches</h3>
        <Feedback state={hospitals} />
        {ready &&
          hospitals.data?.map((h) => (
            <Action key={h.id} run={() => api.prealert(id, h.id)}>
              Prealert {h.name}
            </Action>
          ))}
        <div className="row">
          <Action run={() => api.transition(id, 'resolve')}>
            Resolve incident
          </Action>
          <Action danger run={() => api.transition(id, 'cancel')}>
            Cancel incident
          </Action>
        </div>
        <Feedback state={timeline} />
        {timeline.data?.map((t) => (
          <p key={t.id}>{t.message}</p>
        ))}
      </section>
      <Advisory id={id} active />
    </div>
  )
}
export default function Admin() {
  const [offset, set] = useState(0)
  const [id, select] = useState('')
  const history = useHistory(offset)
  const incidents = history.data?.items || []
  const active = incidents.filter(
    (i) => i.status === 'ACTIVE' && i.demo_mode && !i.is_synthetic,
  )
  const item = active.find((i) => i.id === id) || active[0]
  useIncidentSubscription(item?.id)
  return (
    <div className={item ? 'split' : 'stack'}>
      <section className="panel">
        <h2>Command centre · {active.length} active on this page</h2>
        <Feedback state={history} />
        <MapPanel
          pins={active.flatMap((i) => {
            const point = incidentPoint(i)
            return point ? [{ ...point, label: i.incident_code }] : []
          })}
        />
        {incidents.map((i) => (
          <div className="row" key={i.id}>
            <button disabled={!active.includes(i)} onClick={() => select(i.id)}>
              {i.incident_code}
            </button>
            <Badge value={i.status} /> {i.is_synthetic ? '· Synthetic' : ''}
          </div>
        ))}
        <div className="row">
          <button disabled={!offset} onClick={() => set(offset - 20)}>
            Previous
          </button>
          <button
            disabled={offset + 20 >= (history.data?.total || 0)}
            onClick={() => set(offset + 20)}
          >
            Next
          </button>
        </div>
      </section>
      {item && (
        <div>
          <h2 className="mb-3 font-bold">{item.incident_code}</h2>
          <Coordinate
            key={item.id}
            id={item.id}
            dispatch={item.dispatch_id}
            ready={confirmedIncident(item)}
          />
        </div>
      )}
    </div>
  )
}

import { Badge, Heading } from '../components/Workspace'
import { Radio, Ambulance, ShieldCheck, Inbox, Building2 } from 'lucide-react'
import { useState } from 'react'
import { useAccount, useIncidentSubscription } from './session'
import { useRead, useAction, useStale } from './hooks'
import { Action, Feedback, Share, MapPanel, Tracking } from './Common'
import type {
  Availability,
  DispatchStatus,
  Invitation,
  ResponderStatus,
} from '../services/api/types'

const next: Partial<Record<DispatchStatus, DispatchStatus[]>> = {
  REQUESTED: ['ACCEPTED', 'DECLINED'],
  ACCEPTED: ['EN_ROUTE'],
  EN_ROUTE: ['ON_SCENE'],
  ON_SCENE: ['PATIENT_PICKED_UP'],
  PATIENT_PICKED_UP: ['TRANSPORTING'],
  TRANSPORTING: ['COMPLETED'],
}
function LiveIncidentChoice({
  ids,
  selected,
  select,
}: {
  ids: string[]
  selected: string
  select: (id: string) => void
}) {
  const unique = [...new Set(ids)]
  if (unique.length < 2) return null
  return (
    <label>
      Live incident
      <select
        value={unique.includes(selected) ? selected : unique[0]}
        onChange={(e) => select(e.target.value)}
      >
        {unique.map((id) => (
          <option key={id} value={id}>
            Incident {id.slice(0, 8)}
          </option>
        ))}
      </select>
    </label>
  )
}
function Driver() {
  const { api } = useAccount()
  const q = useRead(['unit'], api.unit)
  const dispatches = useRead(['dispatches'], api.dispatches)
  const activeDispatches = dispatches.data?.filter((d) => !!next[d.status])
  const [selected, select] = useState('')
  useIncidentSubscription(
    activeDispatches?.find((d) => d.incident_id === selected)?.incident_id ??
      activeDispatches?.[0]?.incident_id,
  )
  const u = q.data
  const expired = useStale(u?.location_updated_at)
  const job = useAction()
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <section className="panel">
        <Heading icon={Ambulance}>My ambulance</Heading>
        <Feedback state={q} />
        {u && (
          <>
            <h3>
              {u.vehicle_number} <Badge value={u.status} />
            </h3>
            {['AVAILABLE', 'OFFLINE'].includes(u.status) && (
              <Action
                run={() =>
                  api.unitStatus(
                    u.status === 'AVAILABLE' ? 'OFFLINE' : 'AVAILABLE',
                  )
                }
              >
                {u.status === 'AVAILABLE' ? 'Go offline' : 'Go available'}
              </Action>
            )}
            {u.status !== 'OFFLINE' && (
              <>
                <Share send={(loc) => api.position('ambulances', loc)} />
                {(u.stale || expired) && (
                  <p role="alert">Missing or stale GPS. Share a current fix.</p>
                )}
              </>
            )}
            {u.location_updated_at && (
              <p>
                Last fix ·{' '}
                {new Date(u.location_updated_at).toLocaleTimeString()}
              </p>
            )}
          </>
        )}
      </section>
      <section className="panel">
        <Heading icon={Radio}>My dispatches</Heading>
        <Feedback state={dispatches} />
        <LiveIncidentChoice
          ids={activeDispatches?.map((d) => d.incident_id) ?? []}
          selected={selected}
          select={select}
        />
        {dispatches.data?.length === 0 && (
          <p className="muted">No dispatches yet.</p>
        )}
        <Feedback state={job} />
        {dispatches.data?.map((d) => (
          <div className="item" key={d.id}>
            {next[d.status] ? (
              <>
                <Tracking id={d.id} driver />
                {d.status === 'TRANSPORTING' && (
                  <p>Complete only after staff confirm arrival and handover.</p>
                )}
                <div className="row">
                  {next[d.status]?.map((status) => (
                    <button
                      disabled={job.isPending}
                      key={status}
                      onClick={() =>
                        job.mutate(() => api.dispatchStatus(d.id, status))
                      }
                    >
                      {status.replaceAll('_', ' ')}
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <p>
                {d.status} · {d.id.slice(0, 8)}
              </p>
            )}
          </div>
        ))}
      </section>
    </div>
  )
}
function Invite({ item: i }: { item: Invitation }) {
  const { api } = useAccount()
  const [safe, set] = useState(false)
  const steps: Partial<Record<ResponderStatus, ResponderStatus>> = {
    ACCEPTED: 'ON_MY_WAY',
    ON_MY_WAY: 'ON_SCENE',
    ON_SCENE: 'COMPLETED',
    NEED_MORE_HELP: 'COMPLETED',
  }
  const step = steps[i.status]
  return (
    <div className="item">
      <h3>
        {i.assigned_role} <Badge value={i.status} />
      </h3>
      {i.status === 'INVITED' ? (
        <>
          <p>
            Approximate area ·{' '}
            {i.approximate
              ? `Within roughly ${i.approximate.radius_m} m`
              : 'Unavailable'}
          </p>
          <label>
            <input
              type="checkbox"
              checked={safe}
              onChange={(e) => set(e.target.checked)}
            />
            I will avoid unsafe scenes, follow professional instructions and
            stay within my training.
          </label>
          <div className="row">
            <Action
              disabled={!safe}
              run={() => api.respond(i.id, 'accept', safe)}
            >
              Accept
            </Action>
            <Action run={() => api.respond(i.id, 'decline')}>Decline</Action>
          </div>
        </>
      ) : (
        step && (
          <>
            {i.incident_location && (
              <MapPanel
                pins={[{ ...i.incident_location, label: 'Assigned incident' }]}
              />
            )}
            <div className="row">
              <Action run={() => api.responderStatus(i.id, step)}>
                {step.replaceAll('_', ' ')}
              </Action>
              {i.status !== 'NEED_MORE_HELP' && (
                <Action danger run={() => api.escalate(i.id)}>
                  Need more help
                </Action>
              )}
            </div>
          </>
        )
      )}
    </div>
  )
}
function Responder() {
  const { api } = useAccount()
  const q = useRead(['responder'], api.responder)
  const invites = useRead(['invites'], api.invitations)
  const [selected, select] = useState('')
  const active = invites.data?.filter(
    (i) => !['DECLINED', 'COMPLETED', 'CANCELLED'].includes(i.status),
  )
  useIncidentSubscription(
    active?.find((i) => i.incident_id === selected)?.incident_id ??
      active?.[0]?.incident_id,
  )
  const r = q.data
  return (
    <div className="split">
      <section className="panel">
        <Heading icon={ShieldCheck}>Availability</Heading>
        <Feedback state={q} />
        {r && (
          <>
            <p>{r.verification_status} · Demo verification only</p>
            <Action
              disabled={r.verification_status !== 'DEMO_VERIFIED'}
              run={() => api.available(!r.is_available)}
            >
              {r.is_available ? 'Go offline' : 'Go available'}
            </Action>
            {r.is_available && (
              <Share send={(fix) => api.position('responders', fix)} />
            )}
          </>
        )}
      </section>
      <section className="panel">
        <Heading icon={Inbox}>Invitations</Heading>
        <Feedback state={invites} />
        <LiveIncidentChoice
          ids={active?.map((i) => i.incident_id) ?? []}
          selected={selected}
          select={select}
        />
        {invites.data?.length === 0 && (
          <p className="muted">No invitations yet.</p>
        )}
        {invites.data?.map((i) => (
          <Invite key={i.id} item={i} />
        ))}
      </section>
    </div>
  )
}
function Capacity({ v }: { v: Availability }) {
  const { api } = useAccount()
  const job = useAction()
  return (
    <form
      className="item"
      onSubmit={(e) => {
        e.preventDefault()
        const f = new FormData(e.currentTarget)
        job.mutate(() =>
          api.capacity({
            emergency_beds_available: Number(f.get('emergency_beds_available')),
            icu_beds_available: Number(f.get('icu_beds_available')),
            trauma_team_available: f.has('trauma_team_available'),
            ct_scan_available: f.has('ct_scan_available'),
            blood_bank_available: f.has('blood_bank_available'),
            accepting_patients: f.has('accepting_patients'),
          }),
        )
      }}
    >
      {(['emergency_beds_available', 'icu_beds_available'] as const).map(
        (k) => (
          <label key={k}>
            {k.replaceAll('_', ' ')}
            <input
              name={k}
              type="number"
              required
              min={0}
              defaultValue={v[k]}
            />
          </label>
        ),
      )}
      {(
        [
          'trauma_team_available',
          'ct_scan_available',
          'blood_bank_available',
          'accepting_patients',
        ] as const
      ).map((k) => (
        <label key={k}>
          <input name={k} type="checkbox" defaultChecked={v[k]} />
          {k.replaceAll('_', ' ')}
        </label>
      ))}
      <button disabled={job.isPending}>Save availability</button>
      <Feedback state={job} />
    </form>
  )
}
function PrealertReject({ id }: { id: string }) {
  const { api } = useAccount()
  const [reason, setReason] = useState('')
  return (
    <div>
      <label>
        Rejection reason
        <input
          maxLength={1000}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      </label>
      <Action
        disabled={!reason.trim()}
        run={() => api.hospitalStatus(id, 'REJECTED', reason.trim())}
      >
        Reject
      </Action>
    </div>
  )
}
function Hospital() {
  const { api } = useAccount()
  const q = useRead(['hospital'], api.hospital)
  const list = useRead(['prealerts'], api.prealerts)
  const [selected, select] = useState('')
  const active = list.data?.filter((a) =>
    ['PENDING', 'ACCEPTED'].includes(a.status),
  )
  useIncidentSubscription(
    active?.find((a) => a.incident_id === selected)?.incident_id ??
      active?.[0]?.incident_id,
  )
  const v = q.data?.availability
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <section className="panel">
        <Heading icon={Building2}>{q.data?.name} · Demo capacity</Heading>
        <Feedback state={q} />
        {v && (
          <>
            <p>
              Last updated ·{' '}
              {v.updated_at
                ? new Date(v.updated_at).toLocaleString()
                : 'Unavailable'}
            </p>
            <Capacity key={v.updated_at} v={v} />
          </>
        )}
      </section>
      <section className="panel">
        <Heading icon={Radio}>Hospital prealerts</Heading>
        <Feedback state={list} />
        <LiveIncidentChoice
          ids={active?.map((a) => a.incident_id) ?? []}
          selected={selected}
          select={select}
        />
        {list.data?.length === 0 && <p className="muted">No prealerts yet.</p>}
        {list.data?.map((a) => (
          <div key={a.id} className="item">
            <Badge value={a.status} />
            <p>{a.emergency_summary}</p>
            {a.status === 'PENDING' && (
              <div className="row">
                <Action run={() => api.hospitalStatus(a.id, 'ACCEPTED')}>
                  Accept
                </Action>
                <PrealertReject id={a.id} />
              </div>
            )}
            {a.status === 'ACCEPTED' && (
              <Action run={() => api.hospitalStatus(a.id, 'PATIENT_ARRIVED')}>
                Confirm patient arrival
              </Action>
            )}
          </div>
        ))}
      </section>
    </div>
  )
}
export default function Respond() {
  const { user } = useAccount()
  return user.role === 'AMBULANCE_DRIVER' ? (
    <Driver />
  ) : user.role === 'RESPONDER' ? (
    <Responder />
  ) : (
    <Hospital />
  )
}

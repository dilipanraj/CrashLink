import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { useAccount } from './session'
import { Action, Advisory, Feedback, MapPanel, Share, Tracking } from './Common'
import { useAction, useHistory, useRead, gps } from './hooks'
import type { IncidentInput, Point, Source } from '../services/api/types'

function IncidentView({ id }: { id: string }) {
  const { api } = useAccount()
  const query = useRead(['incident', id], () => api.incident(id))
  const incident = query.data
  const timeline = useRead(['timeline', id], () => api.timeline(id), !!incident)
  if (!incident) return <Feedback state={query} />
  const active = incident.status === 'ACTIVE'
  const dispatch =
    incident.dispatch_id ||
    timeline.data?.findLast((t) => t.metadata?.dispatch_id)?.metadata
      ?.dispatch_id
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <section className="panel">
        <Link to="/victim">← Dashboard</Link>
        <h2>
          {incident.incident_code} · {incident.status}
        </h2>
        {incident.status === 'POSSIBLE_CRASH' && (
          <>
            <p role="alert">Pending confirmation. Response has not started.</p>
            <Action run={() => api.transition(id, 'confirm')}>
              Confirm incident
            </Action>
          </>
        )}
        {(active || incident.status === 'POSSIBLE_CRASH') && (
          <Action danger run={() => api.transition(id, 'cancel')}>
            Cancel incident
          </Action>
        )}
        {active && (
          <>
            <Share
              send={({ latitude, longitude, accuracy }) =>
                api.track(id, { latitude, longitude, accuracy })
              }
            />
            <MapPanel pins={[{ ...incident, label: 'Incident' }]} />
            {dispatch && <Tracking id={dispatch} />}
          </>
        )}
      </section>
      <div className="space-y-4">
        <section className="panel">
          <h2>Rescue timeline</h2>
          <Feedback state={timeline} />
          {timeline.data?.map((t) => (
            <div className="item" key={t.id}>
              <small>{new Date(t.created_at).toLocaleString()}</small>
              <p>{t.message}</p>
            </div>
          ))}
        </section>
        <Advisory id={id} active={active} />
      </div>
    </div>
  )
}

function Countdown({
  expire,
  cancel,
}: {
  expire: () => void
  cancel: () => void
}) {
  const { user } = useAccount()
  const [end] = useState(() => Date.now() + 15000)
  const [left, set] = useState(15)
  const prompt =
    {
      en: 'Simulated crash. Are you okay?',
      ta: 'விபத்து ஒத்திகை. நலமாக இருக்கிறீர்களா?',
      hi: 'दुर्घटना अभ्यास। क्या आप ठीक हैं?',
    }[user.preferred_language] || 'Simulated crash'
  useEffect(() => {
    const timer = setInterval(() => {
      const n = Math.max(0, Math.ceil((end - Date.now()) / 1000))
      set(n)
      if (!n) {
        clearInterval(timer)
        expire()
      }
    }, 200)
    return () => clearInterval(timer)
  }, [end, expire])
  useEffect(() => {
    if (!window.speechSynthesis) return
    const speech = new SpeechSynthesisUtterance(prompt)
    speech.lang = user.preferred_language + '-IN'
    speechSynthesis.speak(speech)
    return () => speechSynthesis.cancel()
  }, [prompt, user.preferred_language])
  return (
    <div className="item">
      <h2 aria-live="polite">
        {prompt} · {left}s
      </h2>
      <button onClick={cancel}>I'm OK · cancel simulation</button>
    </div>
  )
}

function Report({ witness }: { witness: boolean }) {
  const { api, user } = useAccount()
  const navigate = useNavigate()
  const [pin, pick] = useState<Point>()
  const [fix, setFix] = useState<
    Point & { accuracy?: number; location_updated_at?: string }
  >()
  const [note, setNote] = useState('')
  const [description, describe] = useState('')
  const [count, setCount] = useState('')
  const [pending, setPending] = useState<IncidentInput>()
  const [countdown, start] = useState(false)
  const lock = useRef(false)
  const request = useRef(0)
  const action = useAction()
  function submit(payload: IncidentInput) {
    if (lock.current) return
    lock.current = true
    start(false)
    action.mutate(
      async () => {
        const record = await api.create(payload)
        if (!record?.id || !record.demo_mode) throw Error('Unverified demo')
        if (
          payload.source === 'SIMULATED_CRASH' &&
          record.status === 'POSSIBLE_CRASH'
        ) {
          try {
            await api.transition(record.id, 'confirm')
          } catch {
            // The pending incident exists. Reconcile by ID and let the user confirm or cancel.
          }
        }
        sessionStorage.removeItem('cl.intent.' + user.id + '.' + payload.source)
        navigate('/victim/incident/' + record.id, { replace: true })
      },
      {
        onSettled: () => {
          lock.current = false
        },
      },
    )
  }
  function begin(source: Source) {
    if (!fix || pending) return
    if (
      fix.location_updated_at &&
      Date.now() - Date.parse(fix.location_updated_at) > 60000
    ) {
      setFix(undefined)
      setNote('Refresh GPS before submitting.')
      return
    }
    const slot = 'cl.intent.' + user.id + '.' + source
    const key = sessionStorage.getItem(slot) || crypto.randomUUID()
    sessionStorage.setItem(slot, key)
    const payload: IncidentInput = {
      latitude: fix.latitude,
      longitude: fix.longitude,
      gps_accuracy: fix.accuracy,
      incident_type: 'ROAD_ACCIDENT',
      source,
      demo_mode: true,
      idempotency_key: key,
      description: description.trim() || undefined,
      reported_victim_count: count ? Number(count) : undefined,
    }
    setPending(payload)
    if (source === 'SIMULATED_CRASH') start(true)
    else submit(payload)
  }
  return (
    <section className="panel">
      <h2>{witness ? 'Witness report' : 'Emergency assistance'}</h2>
      {pending ? (
        countdown ? (
          <Countdown
            expire={() => submit(pending)}
            cancel={() => {
              start(false)
              setPending(undefined)
              sessionStorage.removeItem(
                'cl.intent.' + user.id + '.' + pending.source,
              )
            }}
          />
        ) : (
          <>
            <Feedback state={action} />
            {action.isError && (
              <>
                <p>Unconfirmed. Check history or retry the same request.</p>
                <button onClick={() => submit(pending)}>Retry request</button>
              </>
            )}
          </>
        )
      ) : (
        <>
          <p>Demo only · No emergency services will be contacted.</p>
          <button
            onClick={async () => {
              const attempt = ++request.current
              setFix(undefined)
              setNote('Locating…')
              try {
                const loc = await gps()
                if (attempt !== request.current) return
                setFix(loc)
                pick(undefined)
                setNote('GPS confirmed ±' + Math.round(loc.accuracy) + ' m')
              } catch {
                if (attempt !== request.current) return
                setNote('GPS unavailable. Choose and confirm a pin.')
              }
            }}
          >
            Use current GPS
          </button>
          <p role="status">
            {note || 'No confirmed location. Tap the map to place a pin.'}
          </p>
          <MapPanel
            pins={
              pin || fix
                ? [
                    {
                      ...(pin || fix!),
                      label: pin ? 'Selected pin' : 'Confirmed',
                    },
                  ]
                : []
            }
            pick={(p) => {
              request.current++
              pick(p)
              setFix(undefined)
              setNote('Confirm this pin before submitting.')
            }}
          />
          {pin && (
            <button
              onClick={() => {
                request.current++
                setFix(pin)
                pick(undefined)
                setNote('Manually confirmed location')
              }}
            >
              Confirm pin · {pin.latitude.toFixed(5)},{' '}
              {pin.longitude.toFixed(5)}
            </button>
          )}
          {witness ? (
            <>
              <label>
                Observed conditions
                <textarea
                  maxLength={500}
                  value={description}
                  onChange={(e) => describe(e.target.value)}
                />
              </label>
              <label>
                People involved (optional)
                <input
                  type="number"
                  min={1}
                  value={count}
                  onChange={(e) => setCount(e.target.value)}
                />
              </label>
              <button
                disabled={
                  !fix ||
                  !description.trim() ||
                  (!!count && (!Number.isInteger(+count) || +count < 1))
                }
                onClick={() => begin('WITNESS_REPORT')}
              >
                Submit witness report
              </button>
            </>
          ) : (
            <div className="row">
              <button
                className="danger !px-10 !py-6 !text-2xl"
                disabled={!fix}
                onClick={() => begin('MANUAL_SOS')}
              >
                SOS
              </button>
              <button disabled={!fix} onClick={() => begin('SIMULATED_CRASH')}>
                Simulate crash · 15s
              </button>
            </div>
          )}
        </>
      )}
    </section>
  )
}
function History() {
  const [offset, set] = useState(0)
  const q = useHistory(offset)
  return (
    <section className="panel">
      <h2>My incidents</h2>
      <Feedback state={q} />
      {q.data?.items.map((i) => (
        <div className="item" key={i.id}>
          <Link to={'/victim/incident/' + i.id}>
            {i.incident_code} · {i.status}
          </Link>
          <p>
            {i.source} · {new Date(i.created_at).toLocaleString()}
          </p>
        </div>
      ))}
      <div className="row">
        <button disabled={!offset} onClick={() => set(offset - 20)}>
          Previous
        </button>
        <button
          disabled={offset + 20 >= (q.data?.total || 0)}
          onClick={() => set(offset + 20)}
        >
          Next
        </button>
      </div>
    </section>
  )
}
export default function Victim() {
  const { id } = useParams()
  const { pathname } = useLocation()
  return id ? (
    <IncidentView key={id} id={id} />
  ) : (
    <div className="grid gap-4 lg:grid-cols-2">
      <Report key={pathname} witness={pathname === '/report'} />
      <History />
    </div>
  )
}

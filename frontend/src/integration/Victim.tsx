import { Heading } from '../components/Workspace'
import { Radio, History as HistoryIcon, HeartPulse } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { useAccount, useIncidentSubscription } from './session'
import { Action, Advisory, Feedback, MapPanel, Share, Tracking } from './Common'
import { useAction, useHistory, useRead, useStale } from './hooks'
import { fresh, gps } from './location'
import { FixDetails } from './MapPanel'
import {
  alertDelivery,
  confirmedIncident,
  incidentPoint,
} from '../services/api/compatibility'
import { locationV2 } from '../services/api/client'
import type {
  ConfirmedFix,
  Incident,
  IncidentInput,
  Point,
  Source,
} from '../services/api/types'

const emergencyCopy = {
  en: {
    countdown: 'Simulated crash. Are you okay?',
    cancel: "I'm OK · cancel simulation",
    unavailable: 'Incident location unavailable.',
    waiting:
      'Responder matching and ambulance dispatch are awaiting confirmed coordinates.',
    report:
      'No confirmed location. You can report now and confirm the scene later.',
    pin: 'No confirmed location. Tap the map to place a pin.',
    stale: 'Stale GPS. Locate again or confirm a manual pin.',
  },
  ta: {
    countdown: 'விபத்து ஒத்திகை. நலமாக இருக்கிறீர்களா?',
    cancel: 'நான் நலமாக இருக்கிறேன் · ஒத்திகையை ரத்து செய்',
    unavailable: 'விபத்து நடந்த இடம் தெரியவில்லை.',
    waiting:
      'மீட்பாளர்களையும் ஆம்புலன்ஸையும் அனுப்ப, விபத்து நடந்த இடத்தை உறுதிப்படுத்தவும்.',
    report:
      'இடம் உறுதிசெய்யப்படவில்லை. இப்போது புகாரளித்து, பிறகு இடத்தை உறுதிசெய்யலாம்.',
    pin: 'இடம் உறுதிசெய்யப்படவில்லை. வரைபடத்தைத் தொட்டு இடத்தைக் குறிக்கவும்.',
    stale:
      'GPS தகவல் பழையது. மீண்டும் இடத்தைக் கண்டறியவும் அல்லது வரைபடத்தில் உறுதிசெய்யவும்.',
  },
  hi: {
    countdown: 'दुर्घटना अभ्यास। क्या आप ठीक हैं?',
    cancel: 'मैं ठीक हूँ · अभ्यास रद्द करें',
    unavailable: 'घटना का स्थान उपलब्ध नहीं है।',
    waiting: 'बचावकर्मियों और एम्बुलेंस को भेजने के लिए घटना के स्थान की पुष्टि करें।',
    report: 'स्थान की पुष्टि नहीं हुई है। अभी रिपोर्ट करें और बाद में स्थान की पुष्टि करें।',
    pin: 'स्थान की पुष्टि नहीं हुई है। नक्शे पर टैप करके स्थान चुनें।',
    stale: 'GPS जानकारी पुरानी है। फिर से स्थान ढूँढें या नक्शे पर पुष्टि करें।',
  },
}

function IncidentView({ id }: { id: string }) {
  const { api } = useAccount()
  const query = useRead(['incident', id], () => api.incident(id))
  const incident = query.data
  const timeline = useRead(['timeline', id], () => api.timeline(id), !!incident)
  useIncidentSubscription(incident?.id)
  if (!incident) return <Feedback state={query} />
  const active = incident.status === 'ACTIVE'
  const dispatch =
    incident.dispatch_id ||
    timeline.data?.findLast((t) => t.metadata?.dispatch_id)?.metadata
      ?.dispatch_id
  return (
    <div className="split">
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
        <SceneLocation key={incident.id} incident={incident} />
        {active && dispatch && <Tracking id={dispatch} />}
      </section>
      <div className="space-y-4">
        <section className="panel">
          <Heading icon={Radio}>Rescue timeline</Heading>
          <Feedback state={timeline} />
          <ol className="events">
            {timeline.data?.map((t) => (
              <li key={t.id}>
                <time>{new Date(t.created_at).toLocaleTimeString()}</time>
                <span>{t.message}</span>
              </li>
            ))}
          </ol>
        </section>
        <IncidentAlerts id={id} />
        <Advisory id={id} active={active} />
      </div>
    </div>
  )
}

function IncidentAlerts({ id }: { id: string }) {
  const { api } = useAccount()
  const [offset, setOffset] = useState(0)
  const alerts = useRead(['incident-alerts', id, offset], () =>
    api.alerts(id, offset),
  )
  return (
    <section className="panel">
      <Heading icon={Radio}>Emergency alerts</Heading>
      <Feedback state={alerts} />
      {alerts.data?.total === 0 && <p>No alert records yet.</p>}
      {alerts.data?.items.map((alert) => (
        <div key={alert.id} className="item">
          <strong>{alertDelivery(alert)}</strong>
          <p>{alert.message}</p>
        </div>
      ))}
      {(offset > 0 || (alerts.data?.total ?? 0) > 20) && (
        <div className="row">
          <button disabled={!offset} onClick={() => setOffset(offset - 20)}>
            Previous
          </button>
          <button
            disabled={offset + 20 >= (alerts.data?.total || 0)}
            onClick={() => setOffset(offset + 20)}
          >
            Next
          </button>
        </div>
      )}
    </section>
  )
}

function SceneLocation({ incident }: { incident: Incident }) {
  const { api, user } = useAccount()
  const copy = emergencyCopy[user.preferred_language] || emergencyCopy.en
  const [pin, setPin] = useState<Point>()
  const [locating, setLocating] = useState(false)
  const [error, setError] = useState('')
  const job = useAction()
  const currentScene = useRef(false)
  useEffect(() => {
    currentScene.current = true
    return () => {
      currentScene.current = false
    }
  }, [])
  const point = incidentPoint(incident)
  const open = ['ACTIVE', 'POSSIBLE_CRASH'].includes(incident.status)
  function save(fix: ConfirmedFix) {
    return api.track(incident.id, fix)
  }
  async function recoverGPS() {
    setError('')
    setLocating(true)
    try {
      const { location_updated_at, ...fix } = await gps()
      if (!currentScene.current) return
      await save({
        ...fix,
        location_source: 'GPS',
        recorded_at: location_updated_at,
      })
      setPin(undefined)
    } catch (e) {
      setError(
        e instanceof Error && /GPS|position|coordinates/i.test(e.message)
          ? e.message
          : 'Location update failed. Retry GPS or confirm a pin.',
      )
      throw e
    } finally {
      setLocating(false)
    }
  }
  return (
    <>
      {!point && <p role="status">{copy.unavailable}</p>}
      {point && incident.recorded_at && (
        <p className="muted">
          {incident.location_source === 'GPS'
            ? 'GPS captured '
            : 'Pin confirmed '}
          <time dateTime={incident.recorded_at}>
            {new Date(incident.recorded_at).toLocaleString()}
          </time>
          {incident.location_source === 'GPS' &&
            (incident.gps_accuracy != null
              ? ` · device estimate ±${incident.gps_accuracy} m`
              : ' · accuracy unavailable')}
        </p>
      )}
      {open && !confirmedIncident(incident) && <p>{copy.waiting}</p>}
      <MapPanel
        pins={point ? [{ ...point, label: 'Incident' }] : []}
        pick={open && !job.isPending ? setPin : undefined}
      />
      {open && (
        <>
          {incident.source !== 'WITNESS_REPORT' && (
            <button
              disabled={job.isPending || locating}
              onClick={() => job.mutate(recoverGPS)}
            >
              {locating ? 'Locating…' : 'Update incident using GPS'}
            </button>
          )}
          {pin && (
            <button
              disabled={job.isPending}
              onClick={() =>
                job.mutate(async () => {
                  setError('')
                  await save({
                    ...pin,
                    location_source: 'MANUAL',
                    recorded_at: new Date().toISOString(),
                  })
                  setPin(undefined)
                })
              }
            >
              Confirm scene pin · {pin.latitude.toFixed(5)},{' '}
              {pin.longitude.toFixed(5)}
            </button>
          )}
          {error ? <p role="alert">{error}</p> : <Feedback state={job} />}
          {incident.status === 'ACTIVE' &&
            incident.source !== 'WITNESS_REPORT' &&
            point && (
              <Share
                send={({ location_updated_at, ...fix }) =>
                  location_updated_at
                    ? save({
                        ...fix,
                        location_source: 'GPS',
                        recorded_at: location_updated_at,
                      })
                    : Promise.reject(Error('GPS capture timestamp required'))
                }
              />
            )}
        </>
      )}
    </>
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
  const copy = emergencyCopy[user.preferred_language] || emergencyCopy.en
  const prompt = copy.countdown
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
      <button onClick={cancel}>{copy.cancel}</button>
    </div>
  )
}

function Report({ witness }: { witness: boolean }) {
  const { api, user } = useAccount()
  const copy = emergencyCopy[user.preferred_language] || emergencyCopy.en
  const navigate = useNavigate()
  const [pin, pick] = useState<Point>()
  const [fix, setFix] = useState<
    Point & {
      accuracy?: number
      location_updated_at?: string
      confirmed_at?: string
    }
  >()
  const expired = useStale(fix?.location_updated_at)
  const canReport = locationV2() || (!!fix && !expired)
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
    if (
      countdown &&
      payload.location_source === 'GPS' &&
      !fresh(Date.parse(payload.recorded_at || ''))
    ) {
      start(false)
      setFix(undefined)
      if (!locationV2()) {
        setPending(undefined)
        setNote(
          'Location expired during simulation. Refresh GPS or select a pin.',
        )
        return
      }
      payload = {
        incident_type: payload.incident_type,
        source: payload.source,
        demo_mode: true,
        idempotency_key: payload.idempotency_key,
        description: payload.description,
        reported_victim_count: payload.reported_victim_count,
        location_source: 'UNAVAILABLE',
      }
      setPending(payload)
    }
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
    if (pending) return
    const current =
      fix &&
      (!fix.location_updated_at || fresh(Date.parse(fix.location_updated_at)))
        ? fix
        : undefined
    if (!current && !locationV2()) {
      setNote(
        'The current backend requires a confirmed location. Retry GPS or confirm a pin.',
      )
      return
    }
    request.current++
    const slot = 'cl.intent.' + user.id + '.' + source
    const key = sessionStorage.getItem(slot) || crypto.randomUUID()
    sessionStorage.setItem(slot, key)
    const payload: IncidentInput = {
      ...(current
        ? ({
            latitude: current.latitude,
            longitude: current.longitude,
            gps_accuracy: current.accuracy,
            location_source: current.location_updated_at ? 'GPS' : 'MANUAL',
            recorded_at: current.location_updated_at ?? current.confirmed_at,
          } as const)
        : ({ location_source: 'UNAVAILABLE' } as const)),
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
      <Heading icon={HeartPulse}>
        {witness ? 'Witness report' : 'Emergency assistance'}
      </Heading>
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
          {!witness && (
            <div className="row">
              <button
                className="sos"
                disabled={!canReport}
                onClick={() => begin('MANUAL_SOS')}
              >
                SOS
              </button>
              <button
                disabled={!canReport}
                onClick={() => begin('SIMULATED_CRASH')}
              >
                Simulate crash · 15s
              </button>
            </div>
          )}
          <button
            disabled={note === 'Locating…'}
            onClick={async () => {
              const attempt = ++request.current
              setFix(undefined)
              setNote('Locating…')
              try {
                const loc = await gps()
                if (attempt !== request.current) return
                setFix(loc)
                pick(undefined)
                setNote('GPS confirmed by browser')
              } catch (error) {
                if (attempt !== request.current) return
                setNote((error as Error).message + ' Choose and confirm a pin.')
              }
            }}
          >
            <span>Use current GPS</span> · Locate Me
          </button>
          <p role="status">{note || (locationV2() ? copy.report : copy.pin)}</p>
          {fix?.location_updated_at && (
            <FixDetails
              fix={{ ...fix, location_updated_at: fix.location_updated_at }}
            />
          )}
          {expired && <p role="alert">{copy.stale}</p>}
          {fix && !expired && (
            <div className="item">
              <h3>Emergency message preview · demo only</h3>
              <p>
                Assistance requested at {fix.latitude}, {fix.longitude}.{' '}
                {fix.location_updated_at
                  ? 'Device location'
                  : 'Manually selected · accuracy unavailable'}
              </p>
              <a
                target="_blank"
                rel="noopener noreferrer"
                href={
                  'https://www.google.com/maps/search/?api=1&query=' +
                  encodeURIComponent(fix.latitude + ',' + fix.longitude)
                }
              >
                View confirmed location on Google Maps
              </a>
              <p>Preview only. No message sent.</p>
            </div>
          )}
          <MapPanel
            pins={
              pin || fix
                ? [
                    {
                      ...(pin || fix!),
                      kind: fix?.location_updated_at ? 'user' : undefined,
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
                setFix({ ...pin, confirmed_at: new Date().toISOString() })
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
                  !canReport ||
                  !description.trim() ||
                  (!!count && (!Number.isInteger(+count) || +count < 1))
                }
                onClick={() => begin('WITNESS_REPORT')}
              >
                Submit witness report
              </button>
            </>
          ) : null}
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
      <Heading icon={HistoryIcon}>My incidents</Heading>
      {q.data?.total === 0 && <p className="muted">No incidents recorded.</p>}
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
    <div className="split">
      <Report key={pathname} witness={pathname === '/report'} />
      <History />
    </div>
  )
}

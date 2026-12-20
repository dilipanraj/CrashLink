import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { MapPin, ShieldCheck, Radio, LockKeyhole, Check } from 'lucide-react'
import {
  Workspace,
  Heading,
  Badge,
  ResponseTimeline,
} from '../components/Workspace'
import { useAuth } from '../contexts/AuthContext'
import {
  mockDashboardIncidents,
  type DashboardIncident,
} from '../services/fixtures/dashboardFixtures'

type ResponderStatus =
  | 'INVITED'
  | 'ACCEPTED'
  | 'ON_MY_WAY'
  | 'ON_SCENE'
  | 'NEED_MORE_HELP'
  | 'COMPLETED'
  | 'DECLINED'

export function ResponderPortal() {
  const navigate = useNavigate()
  const { user, logout } = useAuth()

  const displayName = user?.full_name || 'Arun Kumar'
  const displayLabel = user?.label || 'Verified Demo Responder'

  const [incident] = useState<DashboardIncident>(mockDashboardIncidents[0])
  const [status, setStatus] = useState<ResponderStatus>('INVITED')
  const [safetyChecked, setSafetyChecked] = useState(false)
  const [escalated, setEscalated] = useState(false)
  const [declined, setDeclined] = useState(false)

  const handleLogout = () => {
    logout()
    navigate('/login', { replace: true })
  }

  const handleAccept = () => {
    if (!safetyChecked) return
    setStatus('ACCEPTED')
  }

  const handleDecline = () => {
    setStatus('DECLINED')
    setDeclined(true)
  }

  const handleStatusChange = (next: ResponderStatus) => {
    setStatus(next)
    if (next === 'NEED_MORE_HELP') {
      setEscalated(true)
    }
  }

  return (
    <Workspace
      preview
      role="RESPONDER"
      name={displayName}
      subtitle={displayLabel}
      title="Response centre"
      logout={handleLogout}
    >
      {declined ? (
        <section className="card">
          <h2>Invitation declined</h2>
          <p>
            This only changes the preview. No other responders were contacted.
          </p>
          <button onClick={() => setDeclined(false)}>Reset demo</button>
        </section>
      ) : (
        <main className="split">
          <section className="card">
            <div className="between">
              <Heading icon={Radio}>Incident invitation</Heading>
              <Badge value={status} />
            </div>
            <div className="inset">
              <div className="between">
                <span className="caption">
                  {incident.incident_code} · 1 km radius
                </span>
                <Badge value={incident.severity_level} />
              </div>
              <h2 className="mt-3">
                {status === 'INVITED'
                  ? 'Mount Road corridor'
                  : incident.location_name}
              </h2>
              <p className="muted">
                {status === 'INVITED'
                  ? 'Approximate area · 200 m radius'
                  : incident.latitude + ', ' + incident.longitude}{' '}
                · Severity {incident.severity_score}/100
              </p>
            </div>
            {status === 'INVITED' ? (
              <div className="callout info">
                <LockKeyhole />
                <p>
                  Exact location and victim information stay hidden until you
                  confirm scene safety and accept.
                </p>
              </div>
            ) : (
              <div className="inset">
                <Heading icon={MapPin}>Assigned incident</Heading>
                <p>Blood group · {incident.blood_group}</p>
                <p>Emergency contact · {incident.emergency_contact}</p>
              </div>
            )}
            {escalated && (
              <p className="notice">
                Demo search expanded to 3 km. No notifications sent.
              </p>
            )}
            <Heading icon={ShieldCheck}>Scene safety</Heading>
            <ul className="safety">
              <li>Avoid hazards and keep a safe distance from traffic.</li>
              <li>
                Stay within your training. Demo verification is not
                certification.
              </li>
              <li>Follow instructions from emergency professionals.</li>
            </ul>
            {status === 'INVITED' ? (
              <>
                <label className="consent">
                  <input
                    type="checkbox"
                    checked={safetyChecked}
                    onChange={(e) => setSafetyChecked(e.target.checked)}
                  />
                  I have reviewed the safety checks and will protect the
                  victim’s privacy.
                </label>
                <div className="row">
                  <button
                    className="primary"
                    disabled={!safetyChecked}
                    onClick={handleAccept}
                  >
                    <Check />
                    Accept &amp; view location
                  </button>
                  <button onClick={handleDecline}>Decline</button>
                </div>
              </>
            ) : (
              <div className="row">
                {(
                  [
                    'ACCEPTED',
                    'ON_MY_WAY',
                    'ON_SCENE',
                    'NEED_MORE_HELP',
                    'COMPLETED',
                  ] as ResponderStatus[]
                ).map((s) => (
                  <button
                    key={s}
                    aria-pressed={status === s}
                    onClick={() => handleStatusChange(s)}
                  >
                    {s === 'NEED_MORE_HELP'
                      ? 'Need more help · 3 km'
                      : s.replaceAll('_', ' ')}
                  </button>
                ))}
              </div>
            )}
          </section>
          <ResponseTimeline
            steps={incident.timeline}
            title="Demo response timeline"
          />
        </main>
      )}
    </Workspace>
  )
}

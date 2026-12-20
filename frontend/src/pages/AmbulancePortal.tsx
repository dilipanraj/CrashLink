import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Ambulance, MapPin, Navigation, Clock3, Check } from 'lucide-react'
import { Workspace, Heading, Badge } from '../components/Workspace'
import { useAuth } from '../contexts/AuthContext'
import { MapPanel } from '../integration/MapPanel'
import { mockDashboardIncidents } from '../services/fixtures/dashboardFixtures'

type DispatchStatus =
  | 'REQUESTED'
  | 'ACCEPTED'
  | 'EN_ROUTE'
  | 'ON_SCENE'
  | 'PATIENT_PICKED_UP'
  | 'TRANSPORTING'
  | 'COMPLETED'
  | 'DECLINED'
  | 'CANCELLED'

type UnitAvailability = 'AVAILABLE' | 'RESERVED' | 'BUSY' | 'OFFLINE'

const LIFECYCLE_ORDER: DispatchStatus[] = [
  'REQUESTED',
  'ACCEPTED',
  'EN_ROUTE',
  'ON_SCENE',
  'PATIENT_PICKED_UP',
  'TRANSPORTING',
  'COMPLETED',
]

export function AmbulancePortal() {
  const navigate = useNavigate()
  const { user, logout } = useAuth()

  const [incident] = useState(mockDashboardIncidents[0])
  const [dispatchStatus, setDispatchStatus] =
    useState<DispatchStatus>('REQUESTED')
  const [availability, setAvailability] = useState<UnitAvailability>('RESERVED')
  const [transitionError, setTransitionError] = useState<string | null>(null)

  const displayName = user?.full_name || 'Karthik Raj'

  const handleLogout = () => {
    logout()
    navigate('/login', { replace: true })
  }

  const handleAccept = () => {
    setTransitionError(null)
    setDispatchStatus('ACCEPTED')
    setAvailability('BUSY')
  }

  const handleDecline = () => {
    setTransitionError(null)
    setDispatchStatus('DECLINED')
    setAvailability('AVAILABLE')
  }

  const handleCancel = () => {
    setTransitionError(null)
    setDispatchStatus('CANCELLED')
    setAvailability('AVAILABLE')
  }

  const handleAdvanceStatus = (next: DispatchStatus) => {
    setTransitionError(null)

    if (
      dispatchStatus === 'DECLINED' ||
      dispatchStatus === 'CANCELLED' ||
      dispatchStatus === 'COMPLETED'
    ) {
      setTransitionError(
        `Cannot change status from terminal state ${dispatchStatus}.`,
      )
      return
    }

    const currentIndex = LIFECYCLE_ORDER.indexOf(dispatchStatus)
    const nextIndex = LIFECYCLE_ORDER.indexOf(next)

    if (nextIndex === -1) {
      setTransitionError('Invalid dispatch status.')
      return
    }

    if (nextIndex < currentIndex) {
      setTransitionError(
        `Invalid transition: cannot move backward from ${dispatchStatus} to ${next}.`,
      )
      return
    }

    if (nextIndex > currentIndex + 1) {
      setTransitionError(
        `Invalid transition: follow lifecycle step by step (next should be ${
          LIFECYCLE_ORDER[currentIndex + 1]
        }).`,
      )
      return
    }

    setDispatchStatus(next)
    if (next === 'COMPLETED') {
      setAvailability('AVAILABLE')
    } else {
      setAvailability('BUSY')
    }
  }

  const isTerminal =
    dispatchStatus === 'COMPLETED' ||
    dispatchStatus === 'DECLINED' ||
    dispatchStatus === 'CANCELLED'

  return (
    <Workspace
      preview
      role="AMBULANCE_DRIVER"
      name={displayName}
      title="Dispatch console"
      subtitle="TN-01-AB-1234 · Advanced"
      logout={handleLogout}
      actions={
        <label>
          Unit status
          <select
            value={availability}
            onChange={(e) =>
              setAvailability(e.target.value as UnitAvailability)
            }
          >
            {['AVAILABLE', 'RESERVED', 'BUSY', 'OFFLINE'].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
      }
    >
      <main className="split driver">
        <section className="stack">
          <article className="card">
            <div className="between">
              <Heading icon={Ambulance}>Dispatch request</Heading>
              <Badge value={dispatchStatus} />
            </div>
            <div className="between">
              <span className="caption">{incident.incident_code}</span>
              <Badge
                value={
                  incident.severity_level +
                  ' · ' +
                  incident.severity_score +
                  '/100'
                }
              />
            </div>
            <div className="route-line">
              <div>
                <small>Pickup</small>
                <h2>{incident.location_name}</h2>
                <small>
                  {incident.latitude.toFixed(5)},{' '}
                  {incident.longitude.toFixed(5)}
                </small>
              </div>
              <div>
                <small>Destination</small>
                <h3>Chennai Trauma Center</h3>
              </div>
            </div>
            <div className="stats pair">
              <div>
                <MapPin />
                Distance<strong>3.2 km</strong>
              </div>
              <div>
                <Clock3 />
                Estimated arrival<strong>5 min</strong>
              </div>
            </div>
            <p className="muted">
              Demo estimate using straight-line distance. Traffic and driving
              routes are excluded.
            </p>
            {dispatchStatus === 'REQUESTED' ? (
              <div className="row">
                <button className="primary" onClick={handleAccept}>
                  <Check />
                  Accept dispatch
                </button>
                <button onClick={handleDecline}>Decline</button>
              </div>
            ) : !isTerminal ? (
              <div className="row">
                {LIFECYCLE_ORDER.slice(1).map((step) => (
                  <button
                    key={step}
                    aria-pressed={dispatchStatus === step}
                    onClick={() => handleAdvanceStatus(step)}
                  >
                    {step.replaceAll('_', ' ')}
                  </button>
                ))}
                <button onClick={handleCancel}>Cancel dispatch</button>
              </div>
            ) : (
              <p className="inset">Dispatch closed · {dispatchStatus}</p>
            )}
            {transitionError && <p role="alert">{transitionError}</p>}
          </article>
        </section>
        <aside className="card">
          <Heading icon={Navigation}>Pickup map</Heading>
          <MapPanel pins={[{ ...incident, label: 'Demo pickup' }]} />
          <p className="muted">
            Locate Me requests a current position while this page is open. No
            background tracking.
          </p>
        </aside>
      </main>
    </Workspace>
  )
}
export default AmbulancePortal

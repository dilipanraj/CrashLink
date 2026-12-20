import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Hospital, BedDouble, Check, Radio } from 'lucide-react'
import {
  Workspace,
  Heading,
  Badge,
  ResponseTimeline,
} from '../components/Workspace'
import { useAuth } from '../contexts/AuthContext'
import { mockDashboardIncidents } from '../services/fixtures/dashboardFixtures'

type PreAlertStatus = 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'PATIENT_ARRIVED'

export function HospitalPortal() {
  const navigate = useNavigate()
  const { user, logout } = useAuth()

  const displayName = user?.full_name || 'Dr. Meena Krishnan'
  const incident = mockDashboardIncidents[0]

  const [emergencyBeds, setEmergencyBeds] = useState(12)
  const [icuBeds, setIcuBeds] = useState(4)
  const [traumaTeam, setTraumaTeam] = useState(true)
  const [ctScan, setCtScan] = useState(true)
  const [bloodBank, setBloodBank] = useState(true)
  const [acceptingPatients, setAcceptingPatients] = useState(true)

  const [lastUpdatedLabel, setLastUpdatedLabel] = useState('Just now')
  const [savedNotice, setSavedNotice] = useState(false)

  const [preAlertStatus, setPreAlertStatus] =
    useState<PreAlertStatus>('PENDING')
  const [rejectionReason, setRejectionReason] = useState('')
  const [showRejectBox, setShowRejectBox] = useState(false)
  const [timelineEvents, setTimelineEvents] = useState<string[]>([
    'T+60s Hospital prealert awaiting review (simulation)',
  ])

  const handleLogout = () => {
    logout()
    navigate('/login', { replace: true })
  }

  const handleSaveAvailability = () => {
    const now = new Date()
    setLastUpdatedLabel(now.toLocaleTimeString())
    setSavedNotice(true)
    window.setTimeout(() => setSavedNotice(false), 2500)
  }

  const handleAcceptPreAlert = () => {
    setPreAlertStatus('ACCEPTED')
    setShowRejectBox(false)
    const stamp = new Date().toLocaleTimeString()
    setTimelineEvents((prev) => [
      ...prev,
      `T+${stamp} Hospital ACCEPTED pre-alert for ${incident.incident_code}`,
    ])
  }

  const handleRejectPreAlert = () => {
    setPreAlertStatus('REJECTED')
    setShowRejectBox(false)
    setTimelineEvents((prev) => [
      ...prev,
      `Hospital REJECTED pre-alert${
        rejectionReason.trim() ? `: ${rejectionReason.trim()}` : ''
      }`,
    ])
  }

  const handleConfirmArrival = () => {
    setPreAlertStatus('PATIENT_ARRIVED')
    setTimelineEvents((prev) => [
      ...prev,
      `Hospital confirmed PATIENT_ARRIVED for ${incident.incident_code}`,
    ])
  }

  return (
    <Workspace
      preview
      role="HOSPITAL_STAFF"
      name={displayName}
      title="Hospital operations"
      subtitle="Chennai Trauma Center"
      logout={handleLogout}
    >
      <main className="split">
        <section className="stack">
          <article className="card">
            <div className="between">
              <Heading icon={Radio}>Incoming prealert</Heading>
              <Badge value={preAlertStatus} />
            </div>
            <div className="inset">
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
              <h2 className="mt-3">{incident.location_name}</h2>
              <p className="muted">Reported collision · 1 person involved</p>
            </div>
            <div className="callout info">
              <Hospital />
              <p>Ambulance requested · Demo ETA 5 min</p>
            </div>
            <p className="caption">Requested capabilities</p>
            <div className="row">
              {['Emergency department', 'Trauma care', 'CT scan'].map((c) => (
                <span className="chip" key={c}>
                  {c}
                </span>
              ))}
            </div>
            {preAlertStatus === 'PENDING' && (
              <div className="row">
                <button className="primary" onClick={handleAcceptPreAlert}>
                  <Check />
                  Accept prealert
                </button>
                <button onClick={() => setShowRejectBox((v) => !v)}>
                  Reject
                </button>
              </div>
            )}
            {preAlertStatus === 'ACCEPTED' && (
              <button className="primary" onClick={handleConfirmArrival}>
                Confirm patient arrival
              </button>
            )}
            {showRejectBox && preAlertStatus === 'PENDING' && (
              <div className="row">
                <input
                  value={rejectionReason}
                  onChange={(e) => setRejectionReason(e.target.value)}
                  placeholder="Optional rejection reason"
                />
                <button onClick={handleRejectPreAlert}>
                  Confirm rejection
                </button>
              </div>
            )}
          </article>
          <ResponseTimeline
            title="Hospital timeline"
            steps={timelineEvents.map((label) => ({ label, time: 'Demo' }))}
          />
        </section>
        <aside className="card">
          <div className="between">
            <Heading icon={BedDouble}>Bed availability</Heading>
            <Badge value={acceptingPatients ? 'ACCEPTING' : 'PAUSED'} />
          </div>
          <div className="pair beds">
            <label>
              Emergency beds
              <input
                type="number"
                min={0}
                value={emergencyBeds}
                onChange={(e) => setEmergencyBeds(Number(e.target.value))}
              />
            </label>
            <label>
              ICU beds
              <input
                type="number"
                min={0}
                value={icuBeds}
                onChange={(e) => setIcuBeds(Number(e.target.value))}
              />
            </label>
          </div>
          <h3>Resources &amp; admissions</h3>
          <div className="checks">
            {[
              {
                label: 'Trauma team',
                state: traumaTeam,
                update: setTraumaTeam,
              },
              { label: 'CT scan', state: ctScan, update: setCtScan },
              { label: 'Blood bank', state: bloodBank, update: setBloodBank },
              {
                label: 'Accepting patients',
                state: acceptingPatients,
                update: setAcceptingPatients,
              },
            ].map((x) => (
              <label key={x.label}>
                {x.label}
                <input
                  type="checkbox"
                  checked={x.state}
                  onChange={(e) => x.update(e.target.checked)}
                />
              </label>
            ))}
          </div>
          <div className="between">
            <button className="primary" onClick={handleSaveAvailability}>
              Save availability
            </button>
            <small role="status">
              {savedNotice
                ? 'Preview updated'
                : 'Updated · ' + lastUpdatedLabel}
            </small>
          </div>
          <p className="muted">
            Simulated capacity only. Do not use for real patient routing.
          </p>
        </aside>
      </main>
    </Workspace>
  )
}
export default HospitalPortal

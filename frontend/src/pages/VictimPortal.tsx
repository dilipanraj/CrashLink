import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  AlertTriangle,
  FilePlus2,
  UserCog,
  Volume2,
  VolumeX,
  Zap,
  Radio,
  MapPin,
  CheckCircle2,
  Settings2,
} from 'lucide-react'
import {
  Workspace,
  Heading,
  Badge,
  ResponseTimeline,
} from '../components/Workspace'
import { MapPanel } from '../integration/MapPanel'
import { fresh } from '../integration/location'
import ProfileDrawer from '../components/ProfileDrawer'
import WitnessReportModal from '../components/WitnessReportModal'
import AiAdvisoryCard from '../components/AiAdvisoryCard'
import { useGeolocation } from '../hooks/useGeolocation'
import { useAuth } from '../contexts/AuthContext'
import {
  mockDashboardIncidents,
  type DashboardIncident,
} from '../services/fixtures/dashboardFixtures'

type FilterTab = 'ACTIVE' | 'RESOLVED' | 'ALL'
type Language = 'en' | 'ta' | 'hi'

const COUNTDOWN_COPY: Record<
  Language,
  { title: string; subtitle: string; cancel: string; voice: string }
> = {
  en: {
    title: 'Simulated Crash Detected',
    subtitle: 'Confirming emergency in',
    cancel: "I'M OK — Cancel",
    voice:
      'Possible crash detected. 15 seconds to cancel. Press I am OK to cancel.',
  },
  ta: {
    title: 'சிமுலேட் விபத்து கண்டறியப்பட்டது',
    subtitle: 'அவசரநிலை உறுதிப்படுத்தப்படும் வரை',
    cancel: 'நான் நலமாக இருக்கிறேன் — ரத்து செய்',
    voice: 'சாத்தியமான விபத்து. ரத்து செய்ய 15 வினாடிகள்.',
  },
  hi: {
    title: 'सिम्युलेटेड दुर्घटना का पता चला',
    subtitle: 'आपातकाल की पुष्टि हो रही है',
    cancel: 'मैं ठीक हूँ — रद्द करें',
    voice: 'संभावित दुर्घटना। रद्द करने के लिए 15 सेकंड।',
  },
}

export default function VictimPortal() {
  const navigate = useNavigate()
  const { user, logout } = useAuth()
  const userLocation = useGeolocation()

  const [displayName, setDisplayName] = useState(
    () => user?.full_name || 'Taniya Sharma',
  )

  const [incidents, setIncidents] = useState<DashboardIncident[]>(
    mockDashboardIncidents,
  )
  const [selectedId, setSelectedId] = useState<string | null>(
    mockDashboardIncidents[0]?.id ?? null,
  )
  const [tab, setTab] = useState<FilterTab>('ACTIVE')
  const [language, setLanguage] = useState<Language>('en')
  const [voiceActive, setVoiceActive] = useState(true)
  const [sosActive, setSosActive] = useState(false)

  const [profileOpen, setProfileOpen] = useState(false)
  const [witnessOpen, setWitnessOpen] = useState(false)

  const [countdownSeconds, setCountdownSeconds] = useState<number | null>(null)
  const idempotencyKeyRef = useRef<string | null>(null)
  const fix = userLocation.fix
  const latestLocationRef = useRef({ fix, displayName })
  useEffect(() => {
    latestLocationRef.current = { fix, displayName }
  }, [fix, displayName])

  const filteredIncidents = useMemo(() => {
    if (tab === 'ALL') return incidents
    return incidents.filter((i) => i.status === tab)
  }, [incidents, tab])

  const selectedIncident = useMemo(
    () => incidents.find((i) => i.id === selectedId) || null,
    [incidents, selectedId],
  )

  useEffect(() => {
    if (countdownSeconds === null) return

    const timer = window.setTimeout(() => {
      if (countdownSeconds <= 1) {
        const key = idempotencyKeyRef.current || `sim-${Date.now()}-idempotent`
        idempotencyKeyRef.current = key

        const { fix: loc, displayName: reporter } = latestLocationRef.current
        if (!loc || !fresh(Date.parse(loc.location_updated_at))) {
          setCountdownSeconds(null)
          return
        }

        const newIncident: DashboardIncident = {
          id: `inc-${Math.floor(1000 + Math.random() * 9000)}`,
          incident_code: `INC-${Math.floor(1000 + Math.random() * 9000)}`,
          location_name: 'Simulated crash location',
          latitude: loc.latitude,
          longitude: loc.longitude,
          severity_score: 88,
          severity_level: 'CRITICAL',
          status: 'ACTIVE',
          time_label: 'Just now',
          source: 'SIMULATED_CRASH',
          created_at: new Date().toISOString(),
          confirmed_at: new Date().toISOString(),
          response_time_minutes: null,
          resolution_duration_minutes: null,
          timeline: [
            { time: 'T+0s', label: 'Impact Detected by Sensor (simulated)' },
            { time: 'T+12s', label: 'Automated SMS / Push Dispatched (mock)' },
            { time: 'T+25s', label: 'Bystander Beacon (1km Radius Broadcast)' },
            { time: 'T+40s', label: 'Volunteer Acknowledged & En Route' },
            { time: 'T+60s', label: 'Trauma Hospital Pre-Alert Sent' },
            { time: 'T+120s', label: 'Ambulance Dispatched (ETA 5 min)' },
          ],
          filter_status: 'PASS',
          filter_note:
            'Simulated crash confirmed after 15s countdown (demo only).',
          base_impact: 62,
          base_note: 'Simulated collision vector (demo)',
          corridor_bonus: 16,
          night_bonus: 10,
          victim_name: reporter,
          blood_group: 'O+',
          emergency_contact: '+91 98765 43210 (Spouse)',
          ai_advisory: {
            status: 'FALLBACK',
            urgency_level: 'HIGH',
            incident_summary:
              'Simulated crash confirmed after 15s countdown; fallback deterministic advisory.',
            suggested_capabilities: ['EMERGENCY_DEPARTMENT', 'TRAUMA_CARE'],
            uncertainty_notes: 'Demo simulated event only.',
          },
        }

        setIncidents((prev) => [newIncident, ...prev])
        setSelectedId(newIncident.id)
        setTab('ACTIVE')
        setCountdownSeconds(null)
      } else {
        setCountdownSeconds((prev) => (prev !== null ? prev - 1 : null))
      }
    }, 1000)

    return () => window.clearTimeout(timer)
  }, [countdownSeconds])

  const handleStartSimulateCrash = () => {
    idempotencyKeyRef.current = `sim-${Date.now()}-idempotent`
    setCountdownSeconds(15)

    if (voiceActive && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel()
      const utterance = new SpeechSynthesisUtterance(
        COUNTDOWN_COPY[language].voice,
      )
      utterance.lang =
        language === 'ta' ? 'ta-IN' : language === 'hi' ? 'hi-IN' : 'en-US'
      window.speechSynthesis.speak(utterance)
    }
  }

  const handleCancelCountdown = () => {
    setCountdownSeconds(null)
    idempotencyKeyRef.current = null
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel()
    }
  }

  const handleManualSos = () => {
    if (sosActive) {
      setSosActive(false)
      return
    }

    if (!fix || !fresh(Date.parse(fix.location_updated_at))) return
    setSosActive(true)
    const newIncident: DashboardIncident = {
      id: `inc-${Math.floor(1000 + Math.random() * 9000)}`,
      incident_code: `INC-${Math.floor(1000 + Math.random() * 9000)}`,
      location_name: 'Manual SOS location',
      latitude: fix.latitude,
      longitude: fix.longitude,
      severity_score: 96,
      severity_level: 'CRITICAL',
      status: 'ACTIVE',
      time_label: 'Just now',
      source: 'MANUAL_SOS',
      created_at: new Date().toISOString(),
      confirmed_at: new Date().toISOString(),
      response_time_minutes: null,
      resolution_duration_minutes: null,
      timeline: [
        { time: 'T+0s', label: 'Manual SOS Activated Immediately' },
        { time: 'T+12s', label: 'Automated SMS / Push Dispatched (mock)' },
        { time: 'T+25s', label: 'Bystander Beacon (1km Radius Broadcast)' },
        { time: 'T+40s', label: 'Volunteer Acknowledged & En Route' },
        { time: 'T+60s', label: 'Trauma Hospital Pre-Alert Sent' },
        { time: 'T+120s', label: 'Ambulance Dispatched (ETA 5 min)' },
      ],
      filter_status: 'PASS',
      filter_note: 'Manual SOS bypasses false-positive filter.',
      base_impact: 70,
      base_note: 'Manual SOS immediate urgency',
      corridor_bonus: 16,
      night_bonus: 10,
      victim_name: displayName,
      blood_group: 'O+',
      emergency_contact: '+91 98765 43210 (Spouse)',
    }

    setIncidents((prev) => [newIncident, ...prev])
    setSelectedId(newIncident.id)
    setTab('ACTIVE')
  }

  const handleWitnessCreate = (newIncident: DashboardIncident) => {
    setIncidents((prev) => [newIncident, ...prev])
    setSelectedId(newIncident.id)
    setTab('ACTIVE')
  }

  const handleResolve = (id: string) => {
    setIncidents((prev) =>
      prev.map((item) =>
        item.id === id
          ? {
              ...item,
              status: 'RESOLVED' as const,
              resolved_at: new Date().toISOString(),
              resolution_duration_minutes: 18,
              timeline: [
                ...item.timeline,
                {
                  time: 'Resolved',
                  label: 'Marked resolved by authorized demo user',
                },
              ],
            }
          : item,
      ),
    )
  }

  const handleLogout = () => {
    logout()
    navigate('/login', { replace: true })
  }

  const countdownCopy = COUNTDOWN_COPY[language]

  return (
    <Workspace
      preview
      role="VICTIM"
      name={displayName}
      title="Emergency dashboard"
      logout={handleLogout}
      actions={
        <>
          <button onClick={() => setProfileOpen(true)}>
            <UserCog />
            Profile &amp; contacts
          </button>
          <button onClick={() => setWitnessOpen(true)}>
            <FilePlus2 />
            Witness report
          </button>
          <details className="preferences">
            <summary>
              <Settings2 />
              <span>Preferences</span>
            </summary>
            <div className="card">
              <label>
                Language
                <select
                  value={language}
                  onChange={(e) => setLanguage(e.target.value as Language)}
                >
                  <option value="en">English</option>
                  <option value="ta">தமிழ்</option>
                  <option value="hi">हिन्दी</option>
                </select>
              </label>
              <button onClick={() => setVoiceActive((v) => !v)}>
                {voiceActive ? <Volume2 /> : <VolumeX />}Voice{' '}
                {voiceActive ? 'active' : 'muted'}
              </button>
            </div>
          </details>
        </>
      }
    >
      <div className="help-bar card">
        <div>
          <h2>{sosActive ? 'Demo SOS active' : 'Need assistance?'}</h2>
          <p className="muted">
            {fix
              ? 'Current device position available.'
              : 'Select Locate Me on the map to enable SOS. You can also enter a witness location.'}
          </p>
        </div>
        <div className="row">
          <button disabled={!fix} onClick={handleStartSimulateCrash}>
            <Zap />
            Simulate crash
          </button>
          <button
            className="sos"
            disabled={!fix && !sosActive}
            onClick={handleManualSos}
          >
            <AlertTriangle />
            {sosActive ? "I'm OK · Cancel SOS" : "SOS / I'm OK"}
          </button>
        </div>
      </div>
      <div className="victim-layout">
        <aside className="card queue">
          <Heading icon={Radio}>Incidents</Heading>
          <div className="segments">
            {(['ACTIVE', 'RESOLVED', 'ALL'] as FilterTab[]).map((item) => (
              <button
                key={item}
                aria-pressed={tab === item}
                onClick={() => setTab(item)}
              >
                {item.slice(0, 1) + item.slice(1).toLowerCase()}
              </button>
            ))}
          </div>
          <div className="queue-items">
            {filteredIncidents.map((i) => (
              <button
                key={i.id}
                aria-current={selectedId === i.id}
                onClick={() => setSelectedId(i.id)}
              >
                <div className="between">
                  <Badge value={i.severity_level} />
                  <small>{i.time_label}</small>
                </div>
                <strong>{i.location_name}</strong>
                <div className="between">
                  <small>{i.incident_code}</small>
                  <small>{i.severity_score}/100</small>
                </div>
              </button>
            ))}
            {!filteredIncidents.length && <p>No incidents in this view.</p>}
          </div>
        </aside>
        <main className="card rescue">
          <Heading icon={MapPin}>Incident map</Heading>
          <MapPanel
            location={userLocation}
            onSelect={setSelectedId}
            pins={incidents.map((i) => ({
              ...i,
              selected: i.id === selectedId,
              label: i.incident_code,
            }))}
          />
          {selectedIncident && (
            <div className="between">
              <div>
                <small>
                  {selectedIncident.incident_code} · {selectedIncident.status}
                </small>
                <h3>{selectedIncident.location_name}</h3>
              </div>
              {selectedIncident.status !== 'RESOLVED' && (
                <button onClick={() => handleResolve(selectedIncident.id)}>
                  <CheckCircle2 />
                  Mark resolved
                </button>
              )}
            </div>
          )}
        </main>
        <aside className="stack details">
          {selectedIncident ? (
            <>
              <AiAdvisoryCard incident={selectedIncident} language={language} />
              <ResponseTimeline steps={selectedIncident.timeline} />
              <details className="card">
                <summary>Incident details &amp; profile</summary>
                <p>
                  Filter · {selectedIncident.filter_status} ·{' '}
                  {selectedIncident.filter_note}
                </p>
                <p>
                  Base impact {selectedIncident.base_impact} (
                  {selectedIncident.base_note}) · Corridor +
                  {selectedIncident.corridor_bonus} · Night +
                  {selectedIncident.night_bonus}
                </p>
                <p>
                  {selectedIncident.victim_name} ·{' '}
                  {selectedIncident.blood_group}
                </p>
                <p>{selectedIncident.emergency_contact}</p>
                <p className="muted">
                  Demo information only. Respect privacy and follow professional
                  safety instructions.
                </p>
              </details>
            </>
          ) : (
            <p>Select an incident to inspect details.</p>
          )}
        </aside>
      </div>
      {/* PROFILE DRAWER */}
      {profileOpen && (
        <ProfileDrawer
          user={user}
          onClose={() => setProfileOpen(false)}
          onProfileSaved={(nextName) => setDisplayName(nextName)}
        />
      )}

      {/* WITNESS REPORT MODAL */}
      {witnessOpen && (
        <WitnessReportModal
          userLocation={fix}
          victimName={displayName}
          onClose={() => setWitnessOpen(false)}
          onCreateIncident={handleWitnessCreate}
        />
      )}

      {/* SIMULATED CRASH 15s COUNTDOWN MODAL */}
      {countdownSeconds !== null && (
        <div className="fixed inset-0 z-[2000] flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-red-200 bg-white p-6 text-center shadow-2xl dark:border-red-900 dark:bg-slate-900">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-red-100 text-red-600 dark:bg-red-950">
              <AlertTriangle className="h-6 w-6" />
            </div>

            <h3 className="mt-3 text-lg font-extrabold text-slate-900 dark:text-white">
              {countdownCopy.title}
            </h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {countdownCopy.subtitle}
            </p>

            <div className="my-5 text-5xl font-black tracking-tight text-red-600">
              {countdownSeconds}s
            </div>

            <p className="mb-4 rounded-lg bg-amber-50 px-3 py-2 text-[11px] text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
              DEMO ONLY: Physical crash detection is simulated. No real
              emergency service has been contacted.
            </p>

            <button
              type="button"
              onClick={handleCancelCountdown}
              className="w-full rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-700"
            >
              {countdownCopy.cancel}
            </button>
          </div>
        </div>
      )}
    </Workspace>
  )
}

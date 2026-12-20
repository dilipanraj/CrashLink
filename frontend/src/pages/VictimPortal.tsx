import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FilePlus2,
  Filter,
  HeartPulse,
  LogOut,
  Moon,
  PhoneCall,
  Shield,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  UserCog,
  Users,
  Volume2,
  Zap,
} from 'lucide-react'
import {MapPanel} from '../integration/MapPanel'
import {fresh} from '../integration/location'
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
    () => user?.full_name || 'Taniya Sharma'
  )
  const displayLabel = user?.label || 'Judge / Bystander'

  const [incidents, setIncidents] = useState<DashboardIncident[]>(
    mockDashboardIncidents
  )
  const [selectedId, setSelectedId] = useState<string | null>(
    mockDashboardIncidents[0]?.id ?? null
  )
  const [tab, setTab] = useState<FilterTab>('ACTIVE')
  const [darkMode, setDarkMode] = useState(false)
  const [language, setLanguage] = useState<Language>('en')
  const [voiceActive, setVoiceActive] = useState(true)
  const [sosActive, setSosActive] = useState(false)

  const [profileOpen, setProfileOpen] = useState(false)
  const [witnessOpen, setWitnessOpen] = useState(false)

  const [countdownSeconds, setCountdownSeconds] = useState<number | null>(null)
  const idempotencyKeyRef = useRef<string | null>(null)
  const fix=userLocation.fix
  const latestLocationRef=useRef({fix,displayName})
  useEffect(()=>{latestLocationRef.current={fix,displayName}},[fix,displayName])

  const filteredIncidents = useMemo(() => {
    if (tab === 'ALL') return incidents
    return incidents.filter((i) => i.status === tab)
  }, [incidents, tab])

  const selectedIncident = useMemo(
    () => incidents.find((i) => i.id === selectedId) || null,
    [incidents, selectedId]
  )

  useEffect(() => {
    if (countdownSeconds === null) return

    const timer = window.setTimeout(() => {
      if (countdownSeconds <= 1) {
        const key =
          idempotencyKeyRef.current || `sim-${Date.now()}-idempotent`
        idempotencyKeyRef.current = key

        const {fix:loc,displayName:reporter}=latestLocationRef.current
        if(!loc||!fresh(Date.parse(loc.location_updated_at))){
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
            suggested_capabilities: [
              'EMERGENCY_DEPARTMENT',
              'TRAUMA_CARE',
            ],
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
        COUNTDOWN_COPY[language].voice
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

    if(!fix||!fresh(Date.parse(fix.location_updated_at)))return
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
          : item
      )
    )
  }

  const handleLogout = () => {
    logout()
    navigate('/login', { replace: true })
  }

  const countdownCopy = COUNTDOWN_COPY[language]

  return (
    <div className={darkMode ? 'dark' : ''}>
      <div className="flex h-screen w-screen flex-col overflow-hidden bg-slate-100 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
        {/* TOP BAR */}
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-3 py-2 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2">
            <Shield className="h-5 w-5 text-slate-900 dark:text-white" />
            <span className="text-base font-extrabold tracking-tight">
              CrashLink
            </span>
            <span className="rounded bg-red-100 px-2 py-0.5 text-[10px] font-bold text-red-700 dark:bg-red-900/40 dark:text-red-300">
              DEMO / TEST ONLY
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 font-medium dark:border-slate-700 dark:bg-slate-800">
              {displayName} ({displayLabel})
            </span>

            <button
              type="button"
              onClick={() => setProfileOpen(true)}
              className="flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 font-medium hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:hover:bg-slate-700"
            >
              <UserCog className="h-3.5 w-3.5" />
              Profile &amp; Contacts
            </button>

            <button
              type="button"
              onClick={() => setWitnessOpen(true)}
              className="flex items-center gap-1 rounded-md border border-orange-300 bg-orange-50 px-2.5 py-1 font-medium text-orange-800 hover:bg-orange-100 dark:border-orange-800 dark:bg-orange-950/60 dark:text-orange-200"
            >
              <FilePlus2 className="h-3.5 w-3.5" />
              Witness Report
            </button>

            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value as Language)}
              className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-800"
              aria-label="Language"
            >
              <option value="en">English (US)</option>
              <option value="ta">Tamil (தமிழ்)</option>
              <option value="hi">Hindi (हिन्दी)</option>
            </select>

            <button
              type="button"
              onClick={() => setVoiceActive((v) => !v)}
              className={`flex items-center gap-1 rounded-md border px-2.5 py-1 font-medium ${
                voiceActive
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                  : 'border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-800'
              }`}
            >
              <Volume2 className="h-3.5 w-3.5" />
              Voice {voiceActive ? 'Active' : 'Muted'}
            </button>

            <button
              type="button"
              className="flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 font-medium dark:border-slate-700 dark:bg-slate-800"
            >
              <Users className="h-3.5 w-3.5" />
              Bystander View
            </button>

            <button
              type="button"
              disabled={!fix&&!sosActive} onClick={handleManualSos}
              className="flex items-center gap-1 rounded-md bg-red-600 px-3 py-1.5 font-bold text-white hover:bg-red-700"
            >
              <AlertTriangle className="h-3.5 w-3.5" />
              {sosActive ? "I'M OK (Cancel SOS)" : "SOS / I'm OK"}
            </button>

            <button
              type="button"
              disabled={!fix} onClick={handleStartSimulateCrash}
              className="flex items-center gap-1 rounded-md bg-orange-500 px-3 py-1.5 font-bold text-white hover:bg-orange-600"
            >
              <Zap className="h-3.5 w-3.5" />
              Simulate Crash
            </button>

            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              className="flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 font-medium dark:border-slate-700 dark:bg-slate-800"
            >
              {darkMode ? (
                <Sun className="h-3.5 w-3.5" />
              ) : (
                <Moon className="h-3.5 w-3.5" />
              )}
              {darkMode ? 'Light Mode' : 'Dark Mode'}
            </button>

            <button
              type="button"
              onClick={handleLogout}
              className="flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 font-medium hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:hover:bg-slate-700"
            >
              <LogOut className="h-3.5 w-3.5" />
              Logout
            </button>
          </div>
        </header>

        {/* 3-COLUMN BODY */}
        <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[300px_1fr_350px]">
          {/* LEFT PANEL */}
          <aside className="flex min-h-0 flex-col border-r border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <div className="border-b border-slate-200 p-3 dark:border-slate-800">
              <h2 className="text-sm font-bold">Incidents &amp; Dispatches</h2>
              <div className="mt-2 flex gap-2 text-xs">
                {(['ACTIVE', 'RESOLVED', 'ALL'] as FilterTab[]).map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => setTab(item)}
                    className={`rounded px-2 py-1 font-semibold ${
                      tab === item
                        ? 'bg-slate-900 text-white dark:bg-blue-600'
                        : 'text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
                    }`}
                  >
                    {item === 'ACTIVE'
                      ? 'Active'
                      : item === 'RESOLVED'
                        ? 'Resolved'
                        : 'All'}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex-1 space-y-2 overflow-y-auto p-2.5">
              {filteredIncidents.length === 0 && (
                <p className="p-3 text-xs text-slate-500">
                  No incidents in this tab.
                </p>
              )}

              {filteredIncidents.map((incident) => {
                const isSelected = incident.id === selectedId
                const isCritical = incident.severity_level === 'CRITICAL'
                return (
                  <button
                    key={incident.id}
                    type="button"
                    onClick={() => setSelectedId(incident.id)}
                    className={`w-full rounded-lg border-l-4 bg-white p-3 text-left shadow-sm ring-1 transition dark:bg-slate-800 ${
                      isCritical ? 'border-l-red-600' : 'border-l-orange-500'
                    } ${
                      isSelected
                        ? 'ring-2 ring-blue-500'
                        : 'ring-slate-200 dark:ring-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-bold text-white ${
                          isCritical ? 'bg-red-600' : 'bg-orange-500'
                        }`}
                      >
                        {incident.severity_level} ({incident.severity_score})
                      </span>
                      <span className="text-[10px] text-slate-500 dark:text-slate-400">
                        {incident.time_label}
                      </span>
                    </div>

                    <div className="mt-1.5 text-xs font-bold text-slate-900 dark:text-white">
                      {incident.location_name}
                    </div>

                    <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                      <span>ID: {incident.incident_code}</span>
                      <span className="font-semibold text-blue-600 dark:text-blue-400">
                        Filter: {incident.filter_status}
                      </span>
                    </div>
                  </button>
                )
              })}
            </div>
          </aside>

          {/* CENTER MAP */}
          <main className="relative min-h-[360px] overflow-y-auto p-2">
            {!fix&&<p className="text-sm">Use Locate Me for preview SOS or enter a witness location manually.</p>}
            <MapPanel location={userLocation} onSelect={setSelectedId} pins={incidents.map(i=>({...i,selected:i.id===selectedId,label:i.incident_code}))}/>
          </main>

          {/* RIGHT DETAIL PANEL */}
          <aside className="flex min-h-0 flex-col overflow-y-auto border-l border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
            {selectedIncident ? (
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
                  <div>
                    <h2 className="text-sm font-extrabold leading-snug">
                      {selectedIncident.incident_code} —{' '}
                      {selectedIncident.location_name}
                    </h2>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      Status: {selectedIncident.status} | Severity Score:{' '}
                      {selectedIncident.severity_score}/100
                    </p>
                  </div>

                  {selectedIncident.status !== 'RESOLVED' ? (
                    <button
                      type="button"
                      onClick={() => handleResolve(selectedIncident.id)}
                      className="flex shrink-0 items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Mark Resolved
                    </button>
                  ) : (
                    <span className="rounded-md bg-emerald-100 px-2.5 py-1 text-xs font-bold text-emerald-800">
                      RESOLVED
                    </span>
                  )}
                </div>

                {/* AI Advisory */}
                <AiAdvisoryCard incident={selectedIncident} />

                {/* Timeline card */}
                <section className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/60">
                  <div className="mb-2 flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-100">
                    <Clock className="h-4 w-4 text-blue-600" />
                    Golden-Hour Response Timeline (T+0s → T+120s)
                  </div>
                  <ul className="space-y-1.5 text-xs">
                    {selectedIncident.timeline.map((step) => (
                      <li
                        key={`${step.time}-${step.label}`}
                        className="flex items-start gap-2"
                      >
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-700 dark:text-emerald-400" />
                        <span className="font-bold text-slate-900 dark:text-white">
                          {step.time}
                        </span>
                        <span className="text-slate-700 dark:text-slate-300">
                          {step.label}
                        </span>
                      </li>
                    ))}
                  </ul>
                </section>

                {/* False-Positive Filter */}
                <section className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/60">
                  <div className="mb-1.5 flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-100">
                    <ShieldCheck className="h-4 w-4 text-emerald-600" />
                    False-Positive Filter Status
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    Filter Result:{' '}
                    <span className="rounded bg-emerald-100 px-1.5 py-0.5 font-bold text-emerald-800">
                      {selectedIncident.filter_status}
                    </span>{' '}
                    ({selectedIncident.filter_note})
                  </p>
                </section>

                {/* Severity Multipliers */}
                <section className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/60">
                  <div className="mb-1.5 flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-100">
                    <SlidersHorizontal className="h-4 w-4 text-orange-600" />
                    Severity &amp; Corridor Multipliers
                  </div>
                  <ul className="space-y-1 text-xs text-slate-700 dark:text-slate-300">
                    <li>
                      • Base impact {selectedIncident.base_impact} (
                      {selectedIncident.base_note})
                    </li>
                    <li>
                      • High-speed corridor +{selectedIncident.corridor_bonus}
                    </li>
                    <li>• Night hours +{selectedIncident.night_bonus}</li>
                  </ul>
                </section>

                {/* Victim Profile */}
                <section className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/60">
                  <div className="mb-1.5 flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-100">
                    <HeartPulse className="h-4 w-4 text-purple-600" />
                    Victim Profile &amp; Good Samaritan Protection
                  </div>
                  <div className="space-y-1 text-xs text-slate-700 dark:text-slate-300">
                    <p>
                      <span className="font-bold">Name:</span>{' '}
                      {selectedIncident.victim_name} |{' '}
                      <span className="font-bold">Blood Group:</span>{' '}
                      <span className="font-bold text-red-600">
                        {selectedIncident.blood_group}
                      </span>
                    </p>
                    <p className="flex items-center gap-1">
                      <PhoneCall className="h-3.5 w-3.5 text-slate-500" />
                      <span className="font-bold">Emergency Contacts:</span>{' '}
                      {selectedIncident.emergency_contact}
                    </p>
                    <div className="mt-2 rounded-md border border-purple-200 bg-purple-50 px-2.5 py-1.5 text-[11px] font-semibold text-purple-800 dark:border-purple-800 dark:bg-purple-950/60 dark:text-purple-200">
                      ⚖ Protected under Good Samaritan Law (Demo notice)
                    </div>
                  </div>
                </section>

                <div className="flex items-center gap-1 text-[11px] text-slate-400">
                  <Filter className="h-3 w-3" />
                  Demo data only — no real dispatch or diagnosis.
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-500">
                Select an incident to inspect details.
              </p>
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
      </div>
    </div>
  )
}
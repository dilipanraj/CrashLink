import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Building2,
  CheckCircle2,
  Clock,
  LogOut,
  Shield,
  XCircle,
} from 'lucide-react'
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
    'T+60s Trauma Hospital Pre-Alert Sent (Pending staff review)',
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
    <div className="flex min-h-screen w-full flex-col bg-slate-950 text-slate-100">
      {/* HEADER */}
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-900 px-4 py-2.5">
        <div className="flex items-center gap-2">
          <Building2 className="h-5 w-5 text-purple-400" />
          <span className="text-base font-extrabold tracking-tight">
            CrashLink Hospital Staff Portal — Chennai Trauma Center
          </span>
          <span className="rounded bg-red-950 px-2 py-0.5 text-[10px] font-bold text-red-300 ring-1 ring-red-800">
            DEMO / TEST ONLY
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="rounded-md border border-slate-700 bg-slate-800 px-2.5 py-1 font-medium">
            {displayName} ({user?.label || 'Hospital Staff'})
          </span>
          <button
            type="button"
            onClick={handleLogout}
            className="flex items-center gap-1 rounded-md border border-slate-700 bg-slate-800 px-2.5 py-1 font-medium hover:bg-slate-700"
          >
            <LogOut className="h-3.5 w-3.5" />
            Logout
          </button>
        </div>
      </header>

      {/* BODY */}
      <main className="mx-auto grid w-full max-w-6xl flex-1 grid-cols-1 gap-4 p-4 lg:grid-cols-[0.95fr_1.05fr]">
        {/* LEFT: PRE-ALERT LIST & DETAIL */}
        <section className="space-y-4">
          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5 shadow-xl">
            <div className="flex items-center justify-between">
              <h1 className="text-sm font-bold text-slate-200">
                Incoming Pre-Alerts (Demo)
              </h1>
              <span className="rounded bg-purple-950 px-2.5 py-0.5 text-xs font-bold text-purple-200 ring-1 ring-purple-800">
                1 Active
              </span>
            </div>

            <div className="mt-3 rounded-xl border border-purple-800/70 bg-purple-950/30 p-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold text-white">
                  {incident.incident_code} — {incident.location_name}
                </span>
                <span className="rounded bg-slate-800 px-2 py-0.5 text-[11px] font-bold text-purple-300">
                  {preAlertStatus}
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-300">
                Urgency: {incident.severity_level} ({incident.severity_score}
                /100) | Reported Victim Count: 1
              </p>

              <div className="mt-3 space-y-1.5 border-t border-purple-900/60 pt-3 text-xs text-slate-300">
                <div>
                  <strong className="text-white">Emergency Summary:</strong>{' '}
                  Reported collision; pre-ambulance coordination active.
                </div>
                <div>
                  <strong className="text-white">Dispatch Progress:</strong>{' '}
                  Ambulance REQUESTED / EN ROUTE (ETA 5 min)
                </div>
                <div>
                  <strong className="text-white">
                    Required Capabilities:
                  </strong>{' '}
                  EMERGENCY_DEPARTMENT, TRAUMA_CARE, CT_SCAN
                </div>
              </div>

              {/* ACTIONS */}
              <div className="mt-4 flex flex-wrap gap-2">
                {preAlertStatus === 'PENDING' && (
                  <>
                    <button
                      type="button"
                      onClick={handleAcceptPreAlert}
                      className="flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Accept Pre-Alert
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowRejectBox((v) => !v)}
                      className="flex items-center gap-1 rounded-lg border border-red-800 bg-red-950/60 px-3 py-1.5 text-xs font-bold text-red-300 hover:bg-red-900/60"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      Reject
                    </button>
                  </>
                )}

                {preAlertStatus === 'ACCEPTED' && (
                  <button
                    type="button"
                    onClick={handleConfirmArrival}
                    className="flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-blue-700"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Confirm PATIENT_ARRIVED
                  </button>
                )}
              </div>

              {showRejectBox && preAlertStatus === 'PENDING' && (
                <div className="mt-3 space-y-2 rounded-lg border border-slate-700 bg-slate-950/70 p-3">
                  <input
                    type="text"
                    value={rejectionReason}
                    onChange={(e) => setRejectionReason(e.target.value)}
                    placeholder="Optional rejection reason (e.g., no ICU bed)"
                    className="w-full rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white outline-none focus:border-red-500"
                  />
                  <button
                    type="button"
                    onClick={handleRejectPreAlert}
                    className="rounded-md bg-red-600 px-3 py-1 text-xs font-bold text-white hover:bg-red-700"
                  >
                    Submit Rejection
                  </button>
                </div>
              )}
            </div>

            {/* Pre-alert Timeline Events */}
            <div className="mt-4">
              <h2 className="flex items-center gap-1 text-xs font-bold text-slate-300">
                <Clock className="h-3.5 w-3.5 text-purple-400" />
                Pre-Alert &amp; Hospital Timeline
              </h2>
              <ul className="mt-2 space-y-1 text-[11px] text-slate-400">
                {timelineEvents.map((ev, idx) => (
                  <li key={idx}>• {ev}</li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        {/* RIGHT: AVAILABILITY FORM */}
        <aside className="rounded-2xl border border-slate-800 bg-slate-900 p-5 shadow-xl">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-1.5 text-sm font-bold text-white">
              <Shield className="h-4 w-4 text-emerald-400" />
              Hospital Capability &amp; Availability
            </h2>
            <span className="text-[11px] text-slate-400">Demo capacity</span>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3">
            <label className="block text-xs">
              <span className="text-slate-300">Emergency Beds Available</span>
              <input
                type="number"
                min={0}
                value={emergencyBeds}
                onChange={(e) => setEmergencyBeds(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm font-bold text-white"
              />
            </label>

            <label className="block text-xs">
              <span className="text-slate-300">ICU Beds Available</span>
              <input
                type="number"
                min={0}
                value={icuBeds}
                onChange={(e) => setIcuBeds(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm font-bold text-white"
              />
            </label>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
            <label className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-950/70 p-2.5">
              <input
                type="checkbox"
                checked={traumaTeam}
                onChange={(e) => setTraumaTeam(e.target.checked)}
              />
              <span>Trauma Team Available</span>
            </label>

            <label className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-950/70 p-2.5">
              <input
                type="checkbox"
                checked={ctScan}
                onChange={(e) => setCtScan(e.target.checked)}
              />
              <span>CT Scan Available</span>
            </label>

            <label className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-950/70 p-2.5">
              <input
                type="checkbox"
                checked={bloodBank}
                onChange={(e) => setBloodBank(e.target.checked)}
              />
              <span>Blood Bank Available</span>
            </label>

            <label className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-950/70 p-2.5">
              <input
                type="checkbox"
                checked={acceptingPatients}
                onChange={(e) => setAcceptingPatients(e.target.checked)}
              />
              <span className="font-semibold text-emerald-300">
                Accepting Patients
              </span>
            </label>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={handleSaveAvailability}
              className="rounded-lg bg-purple-600 px-4 py-2 text-xs font-bold text-white hover:bg-purple-700"
            >
              Save Availability
            </button>
            <span className="text-[11px] text-slate-400">
              Last updated: {lastUpdatedLabel}
            </span>
          </div>

          {savedNotice && (
            <div className="mt-3 rounded-lg border border-emerald-800 bg-emerald-950/60 px-3 py-2 text-xs font-semibold text-emerald-300">
              Hospital availability saved (demo local state).
            </div>
          )}

          <p className="mt-4 rounded-lg border border-amber-800/60 bg-amber-950/40 p-2.5 text-[11px] text-amber-200">
            DEMO NOTICE: Bed counts, capabilities, and pre-alerts are simulated
            for demonstration and do not represent real hospital capacity.
          </p>
        </aside>
      </main>
    </div>
  )
}

export default HospitalPortal
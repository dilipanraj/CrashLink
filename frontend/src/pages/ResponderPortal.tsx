import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  LogOut,
  MapPin,
  PhoneCall,
  Shield,
  ShieldCheck,
  UserCheck,
} from 'lucide-react'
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
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-slate-950 text-slate-100">
      {/* HEADER */}
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-900 px-4 py-2.5">
        <div className="flex items-center gap-2">
          <Shield className="h-5 w-5 text-blue-500" />
          <span className="text-base font-extrabold tracking-tight">
            CrashLink Responder Portal
          </span>
          <span className="rounded bg-red-950 px-2 py-0.5 text-[10px] font-bold text-red-300 ring-1 ring-red-800">
            DEMO / TEST ONLY
          </span>
        </div>

        <div className="flex items-center gap-3 text-xs">
          <span className="flex items-center gap-1.5 rounded-md border border-slate-700 bg-slate-800 px-3 py-1 font-medium">
            <UserCheck className="h-3.5 w-3.5 text-emerald-400" />
            {displayName} ({displayLabel})
          </span>

          <button
            type="button"
            onClick={handleLogout}
            className="flex items-center gap-1 rounded-md border border-slate-700 bg-slate-800 px-3 py-1 font-medium hover:bg-slate-700"
          >
            <LogOut className="h-3.5 w-3.5" />
            Logout
          </button>
        </div>
      </header>

      {/* MAIN BODY */}
      <main className="flex-1 overflow-y-auto p-4 md:p-6">
        <div className="mx-auto max-w-4xl space-y-6">
          {declined ? (
            <div className="rounded-2xl border border-amber-800/60 bg-amber-950/40 p-6 text-center">
              <AlertTriangle className="mx-auto h-8 w-8 text-amber-400" />
              <h2 className="mt-2 text-lg font-bold">Invitation Declined</h2>
              <p className="mt-1 text-xs text-slate-400">
                You have declined incident {incident.incident_code}. The beacon has
                been automatically rerouted to nearby verified responders.
              </p>
              <button
                type="button"
                onClick={() => setDeclined(false)}
                className="mt-4 rounded-lg bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-700"
              >
                Reset Demo State
              </button>
            </div>
          ) : (
            <>
              {/* BYSTANDER BEACON INVITATION CARD */}
              <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-xl">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-4">
                  <div>
                    <span className="rounded bg-blue-950 px-2.5 py-1 text-xs font-bold text-blue-300 ring-1 ring-blue-800">
                      Bystander Beacon Broadcast (1km Radius)
                    </span>
                    <h1 className="mt-2 text-xl font-extrabold text-white">
                      Incident {incident.incident_code}
                    </h1>
                  </div>

                  <span
                    className={`rounded-full px-3 py-1 text-xs font-bold ${
                      status === 'INVITED'
                        ? 'bg-amber-950 text-amber-300 ring-1 ring-amber-800'
                        : 'bg-emerald-950 text-emerald-300 ring-1 ring-emerald-800'
                    }`}
                  >
                    Responder Status: {status}
                  </span>
                </div>

                {escalated && (
                  <div className="mt-4 rounded-xl border border-orange-800 bg-orange-950/60 p-3.5 text-xs text-orange-200">
                    <strong>Escalation Notice:</strong> Need More Help triggered!
                    Broadcast radius successfully escalated from 1km to 3km.
                    Secondary ambulance &amp; community volunteers notified.
                  </div>
                )}

                {/* PRIVACY / LOCATION STATE */}
                <div className="mt-6 grid gap-6 md:grid-cols-2">
                  <div className="rounded-xl border border-slate-800 bg-slate-950 p-4">
                    <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-400">
                      <MapPin className="h-4 w-4 text-blue-400" />
                      Location &amp; Privacy Safeguards
                    </h3>

                    {status === 'INVITED' ? (
                      <div className="mt-3 space-y-2 text-xs text-slate-300">
                        <p className="rounded bg-amber-950/40 p-2.5 text-amber-300 ring-1 ring-amber-800">
                          🔒 <strong>Privacy Shield Active:</strong> Exact GPS coordinates
                          and victim identity are masked until you accept the beacon and
                          confirm scene safety.
                        </p>
                        <p>
                          <span className="font-semibold">Approximate Area:</span>{' '}
                          Mount Road corridor (~200m radius)
                        </p>
                        <p className="text-slate-400">
                          Severity Score: {incident.severity_score}/100 ({incident.severity_level})
                        </p>
                      </div>
                    ) : (
                      <div className="mt-3 space-y-2 text-xs text-slate-300">
                        <p className="rounded bg-emerald-950/40 p-2.5 text-emerald-300 ring-1 ring-emerald-800">
                          🔓 <strong>Exact Telemetry Unlocked:</strong> Safe Corridor protocol
                          active under Sec 134A MV Act.
                        </p>
                        <p>
                          <span className="font-semibold">Location:</span>{' '}
                          {incident.location_name}
                        </p>
                        <p className="font-mono text-[11px] text-blue-400">
                          Lat: {incident.latitude}, Lon: {incident.longitude}
                        </p>
                        <div className="mt-3 rounded-lg border border-slate-800 bg-slate-900 p-3">
                          <p className="font-bold text-white">Victim Profile (Emergency):</p>
                          <p className="mt-1">Name: {incident.victim_name}</p>
                          <p>Blood Group: <span className="text-red-400 font-bold">{incident.blood_group}</span></p>
                          <p className="flex items-center gap-1 mt-1 text-slate-400">
                            <PhoneCall className="h-3 w-3" />
                            Emergency Contact: {incident.emergency_contact}
                          </p>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-col justify-between rounded-xl border border-slate-800 bg-slate-950 p-4">
                    <div>
                      <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-400">
                        <ShieldCheck className="h-4 w-4 text-emerald-400" />
                        Scene Safety &amp; Legal Notice
                      </h3>
                      <div className="mt-3 space-y-2 text-[11px] text-slate-300">
                        <p>
                          • Avoid dangerous traffic or hazard zones; prioritize your personal safety.
                        </p>
                        <p>
                          • Do not exceed your certified medical training; provide comfort and first aid only as qualified.
                        </p>
                        <p>
                          • Follow instructions from dispatched emergency medical professionals upon arrival.
                        </p>
                        <p className="rounded bg-slate-900 p-2 text-slate-400">
                          Note: Demo verification status does not replace formal statutory medical certification.
                        </p>
                      </div>
                    </div>

                    {status === 'INVITED' && (
                      <div className="mt-4 pt-4 border-t border-slate-800">
                        <label className="flex items-start gap-2 text-xs cursor-pointer">
                          <input
                            type="checkbox"
                            checked={safetyChecked}
                            onChange={(e) => setSafetyChecked(e.target.checked)}
                            className="mt-0.5 rounded border-slate-700 bg-slate-900 text-blue-600 focus:ring-blue-500"
                          />
                          <span className="text-slate-200 font-medium">
                            Mandatory Scene Safety Checklist Confirmed: I will inspect hazards, protect the victim, and adhere to Good Samaritan protections.
                          </span>
                        </label>
                      </div>
                    )}
                  </div>
                </div>

                {/* ACTION BUTTONS */}
                {status === 'INVITED' ? (
                  <div className="mt-6 flex flex-wrap gap-3">
                    <button
                      type="button"
                      disabled={!safetyChecked}
                      onClick={handleAccept}
                      className="flex-1 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      Accept Beacon &amp; Unlock Location
                    </button>
                    <button
                      type="button"
                      onClick={handleDecline}
                      className="rounded-xl border border-slate-700 bg-slate-800 px-4 py-3 text-sm font-bold text-slate-300 hover:bg-slate-700"
                    >
                      Decline
                    </button>
                  </div>
                ) : (
                  <div className="mt-6 space-y-3">
                    <div className="text-xs font-bold text-slate-400 uppercase tracking-wider">
                      Lifecycle Status Transitions:
                    </div>
                    <div className="flex flex-wrap gap-2">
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
                          type="button"
                          onClick={() => handleStatusChange(s)}
                          className={`rounded-lg px-3 py-2 text-xs font-bold transition ${
                            status === s
                              ? 'bg-blue-600 text-white shadow-lg'
                              : 'border border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700'
                          }`}
                        >
                          {s === 'NEED_MORE_HELP' ? '⚠️ Need More Help (Escalate 3km)' : s}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* TIMELINE STEP CARD */}
              <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-xl">
                <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-400">
                  <Clock className="h-4 w-4 text-blue-400" />
                  Golden-Hour Timeline &amp; Audit Trail
                </h3>
                <ul className="mt-4 space-y-2 text-xs">
                  {incident.timeline.map((step) => (
                    <li key={`${step.time}-${step.label}`} className="flex items-center gap-3 rounded-lg bg-slate-950 p-3">
                      <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                      <span className="font-bold text-white">{step.time}</span>
                      <span className="text-slate-300">{step.label}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </>
          )}
        </div>
      </main>
    </div>
  )
}

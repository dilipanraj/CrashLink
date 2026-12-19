import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Ambulance,
  AlertTriangle,
  CheckCircle2,
  Clock,
  LogOut,
  MapPin,
  Navigation,
  Shield,
} from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { useGeolocation } from '../hooks/useGeolocation'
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
  const userLocation = useGeolocation()

  const [incident] = useState(mockDashboardIncidents[0])
  const [dispatchStatus, setDispatchStatus] =
    useState<DispatchStatus>('REQUESTED')
  const [availability, setAvailability] =
    useState<UnitAvailability>('RESERVED')
  const [transitionError, setTransitionError] = useState<string | null>(null)

  const [isStale, setIsStale] = useState(false)
  const [formattedUpdated, setFormattedUpdated] = useState('Pending…')

  const displayName = user?.full_name || 'Karthik Raj'

  useEffect(() => {
    const checkStaleness = () => {
      if (!userLocation.lastUpdated) {
        setIsStale(false)
        setFormattedUpdated('Pending…')
        return
      }
      const updatedMs = Date.parse(userLocation.lastUpdated)
      if (Number.isNaN(updatedMs)) {
        setIsStale(false)
        setFormattedUpdated('Pending…')
        return
      }
      setIsStale(Date.now() - updatedMs > 30000)
      setFormattedUpdated(new Date(updatedMs).toLocaleTimeString())
    }

    const initialTimer = window.setTimeout(checkStaleness, 0)
    const interval = window.setInterval(checkStaleness, 5000)

    return () => {
      window.clearTimeout(initialTimer)
      window.clearInterval(interval)
    }
  }, [userLocation.lastUpdated])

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
        `Cannot change status from terminal state ${dispatchStatus}.`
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
        `Invalid transition: cannot move backward from ${dispatchStatus} to ${next}.`
      )
      return
    }

    if (nextIndex > currentIndex + 1) {
      setTransitionError(
        `Invalid transition: follow lifecycle step by step (next should be ${
          LIFECYCLE_ORDER[currentIndex + 1]
        }).`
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
    <div className="flex min-h-screen w-full flex-col bg-slate-950 text-slate-100">
      {/* HEADER */}
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-900 px-4 py-2.5">
        <div className="flex items-center gap-2">
          <Ambulance className="h-5 w-5 text-orange-500" />
          <span className="text-base font-extrabold tracking-tight">
            CrashLink Ambulance Driver Portal
          </span>
          <span className="rounded bg-red-950 px-2 py-0.5 text-[10px] font-bold text-red-300 ring-1 ring-red-800">
            DEMO / TEST ONLY
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="rounded-md border border-slate-700 bg-slate-800 px-2.5 py-1 font-medium">
            {displayName} — Unit TN-01-AB-1234 (ADVANCED)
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
      <main className="mx-auto grid w-full max-w-6xl flex-1 grid-cols-1 gap-4 p-4 lg:grid-cols-[1.15fr_0.85fr]">
        {/* DISPATCH CARD */}
        <section className="rounded-2xl border border-slate-800 bg-slate-900 p-5 shadow-xl">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-orange-950/70 px-3 py-1 text-xs font-bold text-orange-300 ring-1 ring-orange-800">
              <Shield className="h-3.5 w-3.5" />
              Dispatch Reservation: {incident.incident_code}
            </span>
            <span className="rounded bg-slate-800 px-2.5 py-1 text-xs font-bold text-slate-200">
              Status: {dispatchStatus}
            </span>
          </div>

          <h1 className="mt-3 text-lg font-extrabold">
            {incident.location_name}
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            Severity: {incident.severity_level} ({incident.severity_score}/100)
            {' | '}Destination: Chennai Trauma Center
          </p>

          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
              <div className="text-[11px] text-slate-400">
                Estimated Distance
              </div>
              <div className="mt-0.5 text-base font-extrabold text-white">
                3.2 km
              </div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
              <div className="text-[11px] text-slate-400">Estimated ETA</div>
              <div className="mt-0.5 text-base font-extrabold text-orange-400">
                5 min
              </div>
              <div className="text-[10px] text-slate-500">
                ETA Source: Approx. Haversine fallback
              </div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
              <div className="text-[11px] text-slate-400">
                Unit Availability
              </div>
              <select
                value={availability}
                onChange={(e) =>
                  setAvailability(e.target.value as UnitAvailability)
                }
                className="mt-1 w-full rounded-md border border-slate-700 bg-slate-800 px-2 py-1 text-xs font-bold text-white"
              >
                <option value="AVAILABLE">AVAILABLE</option>
                <option value="RESERVED">RESERVED</option>
                <option value="BUSY">BUSY</option>
                <option value="OFFLINE">OFFLINE</option>
              </select>
            </div>
          </div>

          {/* REQUESTED ACTIONS */}
          {dispatchStatus === 'REQUESTED' && (
            <div className="mt-5 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleAccept}
                className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700"
              >
                <CheckCircle2 className="h-4 w-4" />
                Accept Dispatch
              </button>
              <button
                type="button"
                onClick={handleDecline}
                className="rounded-lg border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-bold text-slate-200 hover:bg-slate-700"
              >
                Decline
              </button>
            </div>
          )}

          {/* LIFECYCLE PROGRESSION */}
          {dispatchStatus !== 'REQUESTED' && !isTerminal && (
            <div className="mt-5 space-y-3">
              <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Dispatch Lifecycle Transitions
              </div>
              <div className="flex flex-wrap gap-2">
                {LIFECYCLE_ORDER.filter((s) => s !== 'REQUESTED').map(
                  (step) => (
                    <button
                      key={step}
                      type="button"
                      onClick={() => handleAdvanceStatus(step)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                        dispatchStatus === step
                          ? 'bg-blue-600 text-white'
                          : 'border border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
                      }`}
                    >
                      {step.replaceAll('_', ' ')}
                    </button>
                  )
                )}
              </div>
              <button
                type="button"
                onClick={handleCancel}
                className="rounded-lg border border-red-800 bg-red-950/60 px-3 py-1.5 text-xs font-bold text-red-300 hover:bg-red-900/60"
              >
                Cancel Dispatch
              </button>
            </div>
          )}

          {transitionError && (
            <div className="mt-3 flex items-center gap-2 rounded-lg border border-amber-800 bg-amber-950/60 px-3 py-2 text-xs text-amber-200">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              {transitionError}
            </div>
          )}

          {isTerminal && (
            <div className="mt-4 rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-xs text-slate-300">
              Dispatch is in terminal state{' '}
              <strong className="text-white">{dispatchStatus}</strong>. Unit
              reservation released where applicable.
            </div>
          )}
        </section>

        {/* FOREGROUND GPS PANEL */}
        <aside className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900 p-5 shadow-xl">
          <h2 className="flex items-center gap-1.5 text-sm font-bold">
            <Navigation className="h-4 w-4 text-orange-400" />
            Foreground GPS &amp; Tracking
          </h2>

          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-emerald-400">
                Live Unit Coordinates
              </span>
              {isStale && (
                <span className="rounded bg-amber-500 px-1.5 py-0.5 text-[10px] font-bold text-slate-950">
                  STALE &gt; 30s
                </span>
              )}
            </div>
            <div className="mt-2 font-mono text-sm text-white">
              {userLocation.latitude.toFixed(5)},{' '}
              {userLocation.longitude.toFixed(5)}
            </div>
            <div className="mt-1 text-slate-400">
              Accuracy: ±{Math.round(userLocation.accuracy)} m
            </div>
            <div className="mt-1 text-slate-400">
              Last updated: {formattedUpdated}
            </div>
            {userLocation.isFallback && (
              <div className="mt-2 rounded bg-amber-950/70 px-2 py-1 text-[11px] text-amber-300">
                Demo fallback location active (Chennai default).
              </div>
            )}
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-xs text-slate-400">
            <div className="flex items-center gap-1 font-bold text-slate-200">
              <Clock className="h-3.5 w-3.5 text-blue-400" />
              Foreground Tracking Notice
            </div>
            <p className="mt-1">
              GPS updates every 5–10 seconds only while this page is open in the
              foreground. Background tracking is not guaranteed in this demo
              MVP.
            </p>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-xs text-slate-300">
            <div className="flex items-center gap-1 font-bold text-white">
              <MapPin className="h-3.5 w-3.5 text-red-400" />
              Pickup &amp; Hospital Context
            </div>
            <p className="mt-1">
              Pickup: {incident.location_name} ({incident.latitude.toFixed(5)},{' '}
              {incident.longitude.toFixed(5)})
            </p>
            <p className="mt-1">Destination: Chennai Trauma Center (Demo)</p>
          </div>
        </aside>
      </main>
    </div>
  )
}

export default AmbulancePortal
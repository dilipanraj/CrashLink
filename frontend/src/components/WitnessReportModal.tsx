import { useState, type FormEvent } from 'react'
import { AlertTriangle, MapPin, Send, X } from 'lucide-react'
import type { DashboardIncident } from '../services/fixtures/dashboardFixtures'

interface WitnessReportModalProps {
  userLocation?: { latitude: number; longitude: number }
  victimName: string
  onClose: () => void
  onCreateIncident: (incident: DashboardIncident) => void
}

export function WitnessReportModal({
  userLocation,
  victimName,
  onClose,
  onCreateIncident,
}: WitnessReportModalProps) {
  const [incidentType, setIncidentType] = useState<
    'ROAD_ACCIDENT' | 'MEDICAL_EMERGENCY' | 'OTHER_EMERGENCY'
  >('ROAD_ACCIDENT')
  const [locationName, setLocationName] = useState(
    'Reported witness location'
  )
  const [landmark, setLandmark] = useState('')
  const [latitude, setLatitude] = useState(() =>
    userLocation?.latitude.toFixed(5)??''
  )
  const [longitude, setLongitude] = useState(() =>
    userLocation?.longitude.toFixed(5)??''
  )
  const [victimCount, setVictimCount] = useState(1)
  const [description, setDescription] = useState('')
  const [error, setError] = useState<string | null>(null)

  const handleUseGps = () => {
    setLatitude(userLocation?.latitude.toFixed(5)??'')
    setLongitude(userLocation?.longitude.toFixed(5)??'')
  }

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    const latNum = Number(latitude)
    const lonNum = Number(longitude)
    if (
      !latitude.trim() || !longitude.trim() || Number.isNaN(latNum) ||
      Number.isNaN(lonNum) ||
      latNum < -90 ||
      latNum > 90 ||
      lonNum < -180 ||
      lonNum > 180
    ) {
      setError('Enter valid coordinates within [-90,90] and [-180,180].')
      return
    }
    if (victimCount < 1) {
      setError('Reported victim count must be at least 1.')
      return
    }

    const severityScore = victimCount >= 3 ? 94 : victimCount === 2 ? 86 : 79
    const severityLevel =
      severityScore >= 90
        ? ('CRITICAL' as const)
        : severityScore >= 80
          ? ('HIGH' as const)
          : ('MEDIUM' as const)

    const newIncident: DashboardIncident = {
      id: `inc-${Math.floor(1000 + Math.random() * 9000)}`,
      incident_code: `INC-${Math.floor(1000 + Math.random() * 9000)}`,
      location_name:
        landmark.trim()
          ? `${locationName.trim()}, ${landmark.trim()}`
          : locationName.trim() || 'Witness Reported Location, Chennai',
      latitude: latNum,
      longitude: lonNum,
      severity_score: severityScore,
      severity_level: severityLevel,
      status: 'ACTIVE',
      time_label: 'Just now',
      source: 'WITNESS_REPORT',
      created_at: new Date().toISOString(),
      confirmed_at: new Date().toISOString(),
      response_time_minutes: null,
      resolution_duration_minutes: null,
      timeline: [
        { time: 'T+0s', label: 'Witness Accident Report Submitted' },
        { time: 'T+12s', label: 'Automated SMS / Push Dispatched (mock)' },
        { time: 'T+25s', label: 'Bystander Beacon (1km Radius Broadcast)' },
        { time: 'T+60s', label: 'Trauma Hospital Pre-Alert Sent' },
      ],
      filter_status: 'PASS',
      filter_note: 'Witness report accepted (observations, not diagnosis).',
      base_impact: Math.min(severityScore, 75),
      base_note: 'Witness-reported conditions (demo)',
      corridor_bonus: 12,
      night_bonus: 8,
      victim_name: victimName,
      blood_group: 'Unknown',
      emergency_contact: 'Not provided by witness',
      ai_advisory: {
        status: 'FALLBACK',
        urgency_level: severityLevel,
        incident_summary: `Witness reported ${incidentType.replaceAll(
          '_',
          ' '
        )} with approx ${victimCount} victim(s).`,
        suggested_capabilities: [
          'EMERGENCY_DEPARTMENT',
          'TRAUMA_CARE',
        ],
        uncertainty_notes:
          'Witness observation only; not a medical diagnosis. Demo fallback advisory.',
      },
    }

    onCreateIncident(newIncident)
    onClose()
  }

  return (
    <div className="fixed inset-0 z-[2500] flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-5 text-slate-900 shadow-2xl dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100">
        <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-orange-500" />
            <h2 className="text-base font-extrabold">
              Witness Accident Report
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Close witness report modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-[11px] text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
          DEMO ONLY: Report observed conditions and location. Do not enter
          medical diagnosis or real patient data.
        </p>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3 text-xs">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <label className="block">
              <span className="font-semibold text-slate-600 dark:text-slate-300">
                Incident Type
              </span>
              <select
                value={incidentType}
                onChange={(e) =>
                  setIncidentType(
                    e.target.value as
                      | 'ROAD_ACCIDENT'
                      | 'MEDICAL_EMERGENCY'
                      | 'OTHER_EMERGENCY'
                  )
                }
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="ROAD_ACCIDENT">Road Accident</option>
                <option value="MEDICAL_EMERGENCY">Medical Emergency</option>
                <option value="OTHER_EMERGENCY">Other Emergency</option>
              </select>
            </label>

            <label className="block">
              <span className="font-semibold text-slate-600 dark:text-slate-300">
                Reported Victim Count
              </span>
              <input
                type="number"
                min={1}
                value={victimCount}
                onChange={(e) => setVictimCount(Number(e.target.value))}
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
              />
            </label>
          </div>

          <label className="block">
            <span className="font-semibold text-slate-600 dark:text-slate-300">
              Location Name
            </span>
            <input
              type="text"
              value={locationName}
              onChange={(e) => setLocationName(e.target.value)}
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
            />
          </label>

          <label className="block">
            <span className="font-semibold text-slate-600 dark:text-slate-300">
              Landmark (optional)
            </span>
            <input
              type="text"
              value={landmark}
              onChange={(e) => setLandmark(e.target.value)}
              placeholder="e.g. Near T. Nagar Flyover"
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
            />
          </label>

          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="font-semibold text-slate-600 dark:text-slate-300">
                Latitude
              </span>
              <input
                type="text"
                value={latitude}
                onChange={(e) => setLatitude(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-mono dark:border-slate-700 dark:bg-slate-800"
              />
            </label>
            <label className="block">
              <span className="font-semibold text-slate-600 dark:text-slate-300">
                Longitude
              </span>
              <input
                type="text"
                value={longitude}
                onChange={(e) => setLongitude(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-mono dark:border-slate-700 dark:bg-slate-800"
              />
            </label>
          </div>

          <button
            type="button"
            disabled={!userLocation} onClick={handleUseGps}
            className="flex items-center gap-1 rounded-md border border-slate-300 bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <MapPin className="h-3.5 w-3.5 text-blue-600" />
            Use My Current GPS
          </button>

          <label className="block">
            <span className="font-semibold text-slate-600 dark:text-slate-300">
              Observed Conditions / Description (no diagnosis)
            </span>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe what you see (e.g., two vehicles stopped, hazards on, bystanders present)"
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
            />
          </label>

          {error && (
            <div className="rounded-lg bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 dark:bg-red-950/60 dark:text-red-300">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-3 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="flex items-center gap-1.5 rounded-lg bg-orange-600 px-4 py-1.5 text-xs font-bold text-white hover:bg-orange-700"
            >
              <Send className="h-3.5 w-3.5" />
              Submit Witness Report
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

export default WitnessReportModal
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Activity,
  BarChart3,
  CheckCircle2,
  FileText,
  LogOut,
  MapPin,
  Shield,
  ShieldAlert,
  Users,
  XCircle,
} from 'lucide-react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { useAuth } from '../contexts/AuthContext'
import { mockDashboardIncidents } from '../services/fixtures/dashboardFixtures'

type AdminTab = 'OVERVIEW' | 'RESPONDERS' | 'ANALYTICS' | 'AUDIT'
type DatasetFilter = 'ALL' | 'SYNTHETIC_DEMO' | 'LIVE_DEMO'

const HOURLY_TREND = [
  { hour: '00:00', synthetic: 4, live: 1 },
  { hour: '03:00', synthetic: 2, live: 0 },
  { hour: '06:00', synthetic: 5, live: 1 },
  { hour: '09:00', synthetic: 9, live: 2 },
  { hour: '12:00', synthetic: 12, live: 2 },
  { hour: '15:00', synthetic: 10, live: 3 },
  { hour: '18:00', synthetic: 15, live: 4 },
  { hour: '21:00', synthetic: 11, live: 2 },
]

const URGENCY_DIST = [
  { name: 'CRITICAL', value: 38, color: '#dc2626' },
  { name: 'HIGH', value: 52, color: '#ea580c' },
  { name: 'MEDIUM', value: 36, color: '#d97706' },
  { name: 'LOW', value: 16, color: '#16a34a' },
]

const AGGREGATED_HOTSPOTS = [
  { cell: 'T. Nagar / Mount Road Grid', incidents: 24, avgScore: 91 },
  { cell: 'Guindy / Anna Salai Grid', incidents: 19, avgScore: 88 },
  { cell: 'OMR Sholinganallur Grid', incidents: 17, avgScore: 79 },
  { cell: 'Kathipara Junction Grid', incidents: 14, avgScore: 84 },
  { cell: 'Velachery Corridor Grid', incidents: 11, avgScore: 76 },
]

const INITIAL_RESPONDERS = [
  {
    id: 'resp-1',
    name: 'Arun Kumar',
    skills: 'CPR, FIRST_AID, SCENE_SAFETY',
    status: 'DEMO_VERIFIED',
  },
  {
    id: 'resp-2',
    name: 'Priya Nair',
    skills: 'BLEEDING_CONTROL, FIRST_AID',
    status: 'PENDING',
  },
  {
    id: 'resp-3',
    name: 'Vikram S',
    skills: 'EMS_COORDINATION, SCENE_SAFETY',
    status: 'PENDING',
  },
]

const AUDIT_LOGS = [
  {
    id: 'log-101',
    action: 'INCIDENT_CREATED',
    entity: 'INC-1251',
    actor: 'Taniya Sharma (VICTIM)',
    time: 'Just now',
  },
  {
    id: 'log-102',
    action: 'AMBULANCE_DISPATCH_REQUESTED',
    entity: 'INC-1251',
    actor: 'System Demo Dispatch',
    time: 'Just now',
  },
  {
    id: 'log-103',
    action: 'HOSPITAL_PREALERT_CREATED',
    entity: 'INC-1251',
    actor: 'System Demo Dispatch',
    time: 'Just now',
  },
  {
    id: 'log-104',
    action: 'RESPONDER_VERIFIED',
    entity: 'resp-1',
    actor: 'Dilipan Raj (ADMIN)',
    time: '5 min ago',
  },
]

export function AdminPortal() {
  const navigate = useNavigate()
  const { user, logout } = useAuth()

  const [activeTab, setActiveTab] = useState<AdminTab>('OVERVIEW')
  const [datasetFilter, setDatasetFilter] = useState<DatasetFilter>('ALL')
  const [responders, setResponders] = useState(INITIAL_RESPONDERS)

  const displayName = user?.full_name || 'Dilipan Raj'

  const totalIncidents =
    datasetFilter === 'SYNTHETIC_DEMO'
      ? 142
      : mockDashboardIncidents.length + 142
  const activeIncidents = mockDashboardIncidents.filter(
    (i) => i.status === 'ACTIVE'
  ).length
  const resolvedIncidents = mockDashboardIncidents.filter(
    (i) => i.status === 'RESOLVED'
  ).length

  const handleLogout = () => {
    logout()
    navigate('/login', { replace: true })
  }

  const toggleResponderVerify = (id: string) => {
    setResponders((prev) =>
      prev.map((r) =>
        r.id === id
          ? {
              ...r,
              status:
                r.status === 'DEMO_VERIFIED' ? 'REJECTED' : 'DEMO_VERIFIED',
            }
          : r
      )
    )
  }

  const trendData = HOURLY_TREND.map((row) => ({
    hour: row.hour,
    count:
      datasetFilter === 'ALL'
        ? row.synthetic + row.live
        : datasetFilter === 'SYNTHETIC_DEMO'
          ? row.synthetic
          : row.live,
  }))

  return (
    <div className="flex min-h-screen w-full flex-col bg-slate-950 text-slate-100">
      {/* HEADER */}
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-900 px-4 py-2.5">
        <div className="flex items-center gap-2">
          <ShieldAlert className="h-5 w-5 text-red-500" />
          <span className="text-base font-extrabold tracking-tight">
            CrashLink Admin Command Centre
          </span>
          <span className="rounded bg-red-950 px-2 py-0.5 text-[10px] font-bold text-red-300 ring-1 ring-red-800">
            DEMO / TEST ONLY
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="rounded-md border border-slate-700 bg-slate-800 px-2.5 py-1 font-medium">
            {displayName} ({user?.label || 'Command Centre'})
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

      {/* KPI STRIP */}
      <section className="border-b border-slate-800 bg-slate-900/60 px-4 py-3">
        <div className="mx-auto grid max-w-6xl grid-cols-2 gap-3 sm:grid-cols-5">
          <div className="rounded-xl border border-slate-800 bg-slate-900 p-3">
            <div className="text-[11px] text-slate-400">Total Incidents</div>
            <div className="mt-1 text-xl font-extrabold text-white">
              {totalIncidents}
            </div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-900 p-3">
            <div className="text-[11px] text-slate-400">Active Incidents</div>
            <div className="mt-1 text-xl font-extrabold text-red-400">
              {activeIncidents}
            </div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-900 p-3">
            <div className="text-[11px] text-slate-400">Resolved Incidents</div>
            <div className="mt-1 text-xl font-extrabold text-emerald-400">
              {resolvedIncidents}
            </div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-900 p-3">
            <div className="text-[11px] text-slate-400">
              Available Ambulances
            </div>
            <div className="mt-1 text-xl font-extrabold text-orange-400">
              8
            </div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-900 p-3">
            <div className="text-[11px] text-slate-400">Online Responders</div>
            <div className="mt-1 text-xl font-extrabold text-blue-400">14</div>
          </div>
        </div>
        <div className="mx-auto mt-2 max-w-6xl text-[11px] text-slate-400">
          Dataset Disclosure: <strong>SYNTHETIC_DEMO</strong> (~150 reproducible
          fictional road accidents) + <strong>LIVE_DEMO</strong> events.
          Cancelled and unconfirmed possible crashes are excluded from confirmed
          accident counts.
        </div>
      </section>

      {/* TABS */}
      <div className="border-b border-slate-800 bg-slate-900 px-4">
        <div className="mx-auto flex max-w-6xl gap-2 overflow-x-auto py-2 text-xs">
          {(
            [
              { id: 'OVERVIEW', label: 'Incident Oversight', icon: Activity },
              {
                id: 'RESPONDERS',
                label: 'Responder Verification',
                icon: Users,
              },
              {
                id: 'ANALYTICS',
                label: 'Analytics & Hotspots',
                icon: BarChart3,
              },
              { id: 'AUDIT', label: 'Audit Logs', icon: FileText },
            ] as const
          ).map((t) => {
            const Icon = t.icon
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-bold transition ${
                  activeTab === t.id
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            )
          })}
        </div>
      </div>

      {/* MAIN CONTENT */}
      <main className="mx-auto w-full max-w-6xl flex-1 p-4">
        {activeTab === 'OVERVIEW' && (
          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4 shadow-xl">
            <h2 className="text-sm font-bold text-white">
              Incident Oversight Table
            </h2>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-800 text-slate-400">
                  <tr>
                    <th className="py-2 pr-3">Code</th>
                    <th className="py-2 pr-3">Location</th>
                    <th className="py-2 pr-3">Severity</th>
                    <th className="py-2 pr-3">Score</th>
                    <th className="py-2 pr-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {mockDashboardIncidents.map((inc) => (
                    <tr key={inc.id}>
                      <td className="py-2 pr-3 font-mono font-bold text-white">
                        {inc.incident_code}
                      </td>
                      <td className="py-2 pr-3 text-slate-300">
                        {inc.location_name}
                      </td>
                      <td className="py-2 pr-3">
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-bold text-white ${
                            inc.severity_level === 'CRITICAL'
                              ? 'bg-red-600'
                              : 'bg-orange-500'
                          }`}
                        >
                          {inc.severity_level}
                        </span>
                      </td>
                      <td className="py-2 pr-3 font-semibold text-slate-200">
                        {inc.severity_score}/100
                      </td>
                      <td className="py-2 pr-3">
                        <span
                          className={`font-bold ${
                            inc.status === 'RESOLVED'
                              ? 'text-emerald-400'
                              : 'text-amber-400'
                          }`}
                        >
                          {inc.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {activeTab === 'RESPONDERS' && (
          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4 shadow-xl">
            <h2 className="text-sm font-bold text-white">
              Responder Verification (Demo Only)
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Demo verification is not actual certification.
            </p>
            <div className="mt-4 space-y-2">
              {responders.map((r) => (
                <div
                  key={r.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-xs"
                >
                  <div>
                    <div className="font-bold text-white">{r.name}</div>
                    <div className="text-slate-400">Skills: {r.skills}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                        r.status === 'DEMO_VERIFIED'
                          ? 'bg-emerald-950 text-emerald-300 ring-1 ring-emerald-700'
                          : r.status === 'REJECTED'
                            ? 'bg-red-950 text-red-300 ring-1 ring-red-700'
                            : 'bg-amber-950 text-amber-300 ring-1 ring-amber-700'
                      }`}
                    >
                      {r.status}
                    </span>
                    <button
                      type="button"
                      onClick={() => toggleResponderVerify(r.id)}
                      className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1 font-bold text-white hover:bg-slate-700"
                    >
                      {r.status === 'DEMO_VERIFIED' ? (
                        <>
                          <XCircle className="h-3.5 w-3.5 text-red-400" />
                          Reject
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                          Demo Verify
                        </>
                      )}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeTab === 'ANALYTICS' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-800 bg-slate-900 p-4">
              <div>
                <h2 className="text-sm font-bold text-white">
                  Analytics &amp; Hotspot Intelligence
                </h2>
                <p className="text-[11px] text-slate-400">
                  Sample size: 142 synthetic demo records + live demo incidents.
                  Aggregated cells only — never raw private coordinates.
                </p>
              </div>

              <div className="flex items-center gap-2 text-xs">
                <label className="text-slate-400">Dataset:</label>
                <select
                  value={datasetFilter}
                  onChange={(e) =>
                    setDatasetFilter(e.target.value as DatasetFilter)
                  }
                  className="rounded-md border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-bold text-white"
                >
                  <option value="ALL">ALL</option>
                  <option value="SYNTHETIC_DEMO">SYNTHETIC_DEMO</option>
                  <option value="LIVE_DEMO">LIVE_DEMO</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
                <h3 className="text-xs font-bold uppercase text-slate-300">
                  Hourly Incident Trend ({datasetFilter})
                </h3>
                <div className="mt-3 h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={trendData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                      <XAxis dataKey="hour" stroke="#94a3b8" fontSize={10} />
                      <YAxis stroke="#94a3b8" fontSize={10} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#0f172a',
                          borderColor: '#334155',
                          color: '#f8fafc',
                          fontSize: '12px',
                        }}
                      />
                      <Bar
                        dataKey="count"
                        fill="#3b82f6"
                        radius={[4, 4, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
                <h3 className="text-xs font-bold uppercase text-slate-300">
                  Urgency Distribution
                </h3>
                <div className="mt-3 h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={URGENCY_DIST}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        outerRadius={75}
                        label
                      >
                        {URGENCY_DIST.map((entry) => (
                          <Cell key={entry.name} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#0f172a',
                          borderColor: '#334155',
                          color: '#f8fafc',
                          fontSize: '12px',
                        }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
              <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase text-slate-300">
                <MapPin className="h-3.5 w-3.5 text-red-400" />
                Aggregated Accident Hotspot Cells (Privacy-Safe Grid)
              </h3>
              <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {AGGREGATED_HOTSPOTS.map((cell) => (
                  <div
                    key={cell.cell}
                    className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-xs"
                  >
                    <div className="font-bold text-white">{cell.cell}</div>
                    <div className="mt-1 text-slate-400">
                      Incidents:{' '}
                      <strong className="text-slate-200">
                        {cell.incidents}
                      </strong>{' '}
                      | Avg Score:{' '}
                      <strong className="text-orange-400">
                        {cell.avgScore}
                      </strong>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'AUDIT' && (
          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4 shadow-xl">
            <h2 className="flex items-center gap-1.5 text-sm font-bold text-white">
              <Shield className="h-4 w-4 text-slate-400" />
              Append-Only Audit Logs (Demo)
            </h2>
            <p className="mt-1 text-[11px] text-slate-400">
              No tokens, passwords, or unnecessary medical data are recorded.
            </p>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-800 text-slate-400">
                  <tr>
                    <th className="py-2 pr-3">Action</th>
                    <th className="py-2 pr-3">Entity</th>
                    <th className="py-2 pr-3">Actor</th>
                    <th className="py-2 pr-3">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {AUDIT_LOGS.map((log) => (
                    <tr key={log.id}>
                      <td className="py-2 pr-3 font-mono font-bold text-blue-300">
                        {log.action}
                      </td>
                      <td className="py-2 pr-3 text-slate-200">{log.entity}</td>
                      <td className="py-2 pr-3 text-slate-300">{log.actor}</td>
                      <td className="py-2 pr-3 text-slate-400">{log.time}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </main>
    </div>
  )
}

export default AdminPortal
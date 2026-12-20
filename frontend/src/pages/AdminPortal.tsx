import { Workspace, Heading, Badge } from '../components/Workspace'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Activity,
  BarChart3,
  CheckCircle2,
  FileText,
  Ambulance,
  MapPin,
  Radio,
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
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { useAuth } from '../contexts/AuthContext'
import { MapPanel } from '../integration/MapPanel'
import {
  aggregatedHotspotPoints,
  mockDashboardIncidents,
  type DashboardIncident,
} from '../services/fixtures/dashboardFixtures'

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

function filterByDateAndDataset(
  incidents: DashboardIncident[],
  dataset: DatasetFilter,
  dateFrom: string,
  dateTo: string,
) {
  if (dataset === 'SYNTHETIC_DEMO') return []

  return incidents.filter((inc) => {
    const day = inc.created_at ? inc.created_at.slice(0, 10) : ''
    if (dateFrom && day && day < dateFrom) return false
    if (dateTo && day && day > dateTo) return false
    return true
  })
}

export function AdminPortal() {
  const navigate = useNavigate()
  const { user, logout } = useAuth()

  const [activeTab, setActiveTab] = useState<AdminTab>('OVERVIEW')
  const [datasetFilter, setDatasetFilter] = useState<DatasetFilter>('ALL')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [responders, setResponders] = useState(INITIAL_RESPONDERS)

  const displayName = user?.full_name || 'Dilipan Raj'

  const filteredIncidents = useMemo(
    () =>
      filterByDateAndDataset(
        mockDashboardIncidents,
        datasetFilter,
        dateFrom,
        dateTo,
      ),
    [datasetFilter, dateFrom, dateTo],
  )

  const syntheticCount = URGENCY_DIST.reduce((sum, item) => sum + item.value, 0)
  const totalIncidents =
    filteredIncidents.length +
    (datasetFilter === 'LIVE_DEMO' ? 0 : syntheticCount)
  const activeIncidents = filteredIncidents.filter(
    (i) => i.status === 'ACTIVE',
  ).length
  const resolvedIncidents = filteredIncidents.filter(
    (i) => i.status === 'RESOLVED',
  ).length

  const responseSamples = filteredIncidents
    .map((i) => i.response_time_minutes)
    .filter((v): v is number => typeof v === 'number')

  const resolutionSamples = filteredIncidents
    .map((i) => i.resolution_duration_minutes)
    .filter((v): v is number => typeof v === 'number')

  const meanResponseTime =
    responseSamples.length > 0
      ? (
          responseSamples.reduce((sum, v) => sum + v, 0) /
          responseSamples.length
        ).toFixed(1)
      : '—'

  const meanResolutionDuration =
    resolutionSamples.length > 0
      ? (
          resolutionSamples.reduce((sum, v) => sum + v, 0) /
          resolutionSamples.length
        ).toFixed(1)
      : '—'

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
          : r,
      ),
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
    <Workspace
      preview
      role="ADMIN"
      name={displayName}
      title="Command centre"
      logout={handleLogout}
      actions={
        <>
          <label>
            From
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
            />
          </label>
          <label>
            To
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
            />
          </label>
          <select
            aria-label="Dataset"
            value={datasetFilter}
            onChange={(e) => setDatasetFilter(e.target.value as DatasetFilter)}
          >
            <option value="ALL">All demo data</option>
            <option value="SYNTHETIC_DEMO">Synthetic history</option>
            <option value="LIVE_DEMO">Live demo</option>
          </select>
        </>
      }
    >
      <main className="stack">
        <div className="stats metrics">
          {(
            [
              [Activity, 'Total incidents', totalIncidents],
              [Radio, 'Active incidents', activeIncidents],
              [CheckCircle2, 'Resolved', resolvedIncidents],
              [Ambulance, 'Available units', 8],
              [Users, 'Online responders', 14],
            ] as const
          ).map(([Icon, label, value]) => (
            <div key={label}>
              <Icon />
              {label}
              <strong>{value}</strong>
            </div>
          ))}
        </div>
        <p className="muted">
          Preview totals include sample data. Date filters apply to incident
          rows only. Charts and capacity are illustrative.
        </p>
        <div className="admin-nav">
          {(
            [
              [Activity, 'OVERVIEW', 'Overview'],
              [Users, 'RESPONDERS', 'Responders'],
              [BarChart3, 'ANALYTICS', 'Analytics & Hotspots'],
              [FileText, 'AUDIT', 'Audit log'],
            ] as const
          ).map(([Icon, key, name]) => (
            <button
              key={key}
              aria-pressed={activeTab === key}
              onClick={() => setActiveTab(key)}
            >
              <Icon />
              {name}
            </button>
          ))}
        </div>
        {activeTab === 'OVERVIEW' && (
          <section className="card">
            <div className="between">
              <Heading icon={Activity}>Incident overview</Heading>
              <small>{filteredIncidents.length} records</small>
            </div>
            <table className="records">
              <thead>
                <tr>
                  {[
                    'Incident',
                    'Date',
                    'Location',
                    'Severity',
                    'Score',
                    'Status',
                  ].map((c) => (
                    <th key={c}>{c}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filteredIncidents.map((i) => (
                  <tr key={i.id}>
                    <td data-title="Incident">
                      <strong>{i.incident_code}</strong>
                    </td>
                    <td data-title="Date">
                      {i.created_at?.slice(0, 10) || 'Demo'}
                    </td>
                    <td data-title="Location">{i.location_name}</td>
                    <td data-title="Severity">
                      <Badge value={i.severity_level} />
                    </td>
                    <td data-title="Score">{i.severity_score}/100</td>
                    <td data-title="Status">
                      <Badge value={i.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!filteredIncidents.length && (
              <p>
                No individual records for this selection. Synthetic history is
                aggregated.
              </p>
            )}
          </section>
        )}
        {activeTab === 'RESPONDERS' && (
          <section className="card">
            <Heading icon={Users}>Responder verification</Heading>
            <p className="muted">
              Demo verification does not certify training.
            </p>
            {responders.map((r) => (
              <div className="between inset" key={r.id}>
                <div>
                  <h3>{r.name}</h3>
                  <small>{r.skills}</small>
                </div>
                <div className="row">
                  <Badge value={r.status} />
                  <button onClick={() => toggleResponderVerify(r.id)}>
                    {r.status === 'DEMO_VERIFIED' ? (
                      <>
                        <XCircle />
                        Reject
                      </>
                    ) : (
                      <>
                        <CheckCircle2 />
                        Verify in demo
                      </>
                    )}
                  </button>
                </div>
              </div>
            ))}
          </section>
        )}
        {activeTab === 'AUDIT' && (
          <section className="card">
            <Heading icon={FileText}>Audit log</Heading>
            <table className="records">
              <thead>
                <tr>
                  <th>Action</th>
                  <th>Entity</th>
                  <th>Actor</th>
                  <th>Time</th>
                </tr>
              </thead>
              <tbody>
                {AUDIT_LOGS.map((l) => (
                  <tr key={l.id}>
                    <td data-title="Action">{l.action.replaceAll('_', ' ')}</td>
                    <td data-title="Entity">{l.entity}</td>
                    <td data-title="Actor">{l.actor}</td>
                    <td data-title="Time">{l.time}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}
        {activeTab === 'ANALYTICS' && (
          <>
            <div className="stats pair">
              <div>
                Mean response · n = {responseSamples.length}
                <strong>{meanResponseTime} min</strong>
              </div>
              <div>
                Mean resolution · n = {resolutionSamples.length}
                <strong>{meanResolutionDuration} min</strong>
              </div>
            </div>
            <div className="split">
              <section className="card">
                <Heading icon={MapPin}>Incident hotspots</Heading>
                <MapPanel
                  pins={aggregatedHotspotPoints.map((p) => ({
                    ...p,
                    label: p.weight + ' demo incidents',
                  }))}
                />
                <p className="muted">
                  Aggregated demo frequency, not a prediction of future risk.
                </p>
                {AGGREGATED_HOTSPOTS.map((cell) => (
                  <div className="between" key={cell.cell}>
                    <strong>{cell.cell}</strong>
                    <small>
                      {cell.incidents} incidents · Mean score {cell.avgScore}
                    </small>
                  </div>
                ))}
              </section>
              <div className="stack">
                <section className="card">
                  <Heading icon={BarChart3}>Hourly incidents</Heading>
                  <ResponsiveContainer width="100%" height={265}>
                    <BarChart data={trendData} margin={{ left: -18, right: 8 }}>
                      <CartesianGrid vertical={false} stroke="var(--line)" />
                      <XAxis
                        dataKey="hour"
                        fontSize={11}
                        stroke="var(--muted)"
                      />
                      <YAxis fontSize={12} stroke="var(--muted)" />
                      <Tooltip
                        contentStyle={{
                          background: 'var(--surface)',
                          color: 'var(--ink)',
                        }}
                      />
                      <Bar
                        dataKey="count"
                        fill="#3276cf"
                        radius={[5, 5, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </section>
                <section className="card">
                  <h2>Urgency distribution</h2>
                  <ResponsiveContainer width="100%" height={265}>
                    <PieChart>
                      <Pie
                        data={URGENCY_DIST}
                        dataKey="value"
                        nameKey="name"
                        outerRadius={94}
                        innerRadius={60}
                      >
                        {URGENCY_DIST.map((e) => (
                          <Cell key={e.name} fill={e.color} />
                        ))}
                      </Pie>
                      <Legend wrapperStyle={{ fontSize: 12 }} />
                      <Tooltip />
                    </PieChart>
                  </ResponsiveContainer>
                </section>
              </div>
            </div>
          </>
        )}
      </main>
    </Workspace>
  )
}
export default AdminPortal

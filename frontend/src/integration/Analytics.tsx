import { useState } from 'react'
import {
  BarChart,
  Bar,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { MapContainer, TileLayer } from 'react-leaflet'
import { latLngBounds } from 'leaflet'
import { HeatmapLayer } from '../components/MapView'
import { useAccount } from './session'
import { useRead } from './hooks'
import { Feedback } from './Common'
import type { Filters, Metrics } from '../services/api/types'

const options = {
  dataset: ['SYNTHETIC_DEMO', 'LIVE_DEMO', 'ALL_DEMO'],
  source: ['MANUAL_SOS', 'SIMULATED_CRASH', 'WITNESS_REPORT'],
  severity: ['UNKNOWN', 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL'],
  incident_type: ['ROAD_ACCIDENT', 'MEDICAL_EMERGENCY', 'OTHER_EMERGENCY'],
  status: ['ACTIVE', 'RESOLVED'],
}
function Chart({
  title,
  rows,
  field,
}: {
  title: string
  rows: object[]
  field: string
}) {
  return (
    <section className="panel">
      <h2>{title}</h2>
      {rows.length ? (
        <ResponsiveContainer width="100%" height={255}>
          <BarChart data={rows} margin={{ bottom: 40, right: 18 }}>
            <CartesianGrid vertical={false} stroke="#334155" />
            <XAxis
              dataKey={field}
              stroke="#cbd5e1"
              angle={-25}
              textAnchor="end"
              fontSize={11}
            />
            <YAxis allowDecimals={false} stroke="#94a3b8" width={36} />
            <Tooltip contentStyle={{ background: '#0f172a' }} />
            <Bar dataKey="count" fill="#60a5fa" radius={[5, 5, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      ) : (
        <p>No observations</p>
      )}
    </section>
  )
}
function Results({ filters }: { filters: Filters }) {
  const { api } = useAccount()
  const q = useRead(['analytics', filters], async () => {
    const read = <K extends keyof Metrics>(name: K) =>
      api.analytics(name, filters)
    const [summary, hotspots, hours, days, locations, times] =
      await Promise.all([
        read('summary'),
        read('hotspots'),
        read('hourly'),
        read('daily'),
        read('locations'),
        read('response-times'),
      ])
    if (
      [summary, hotspots, hours, days, locations, times].some(
        (r) => r.dataset !== filters.dataset,
      )
    )
      throw Error('Dataset mismatch')
    return { summary, hotspots, hours, days, locations, times }
  })
  if (!q.data)
    return (
      <>
        <Feedback state={q} />
        {q.isError && (
          <button onClick={() => q.refetch()}>Retry analytics</button>
        )}
      </>
    )
  const { summary, hotspots, hours, days, locations, times } = q.data
  const { points } = hotspots
  return (
    <>
      <p className="text-amber-300">
        {summary.disclosure} · {summary.timezone} · Historical frequency only,
        no risk prediction
      </p>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Object.entries({
          Incidents: summary.total,
          Active: summary.active,
          Resolved: summary.resolved,
          Dispatches: times.dispatches,
        }).map(([name, value]) => (
          <div key={name} className="panel">
            {name}
            <div className="text-3xl font-bold">{value}</div>
          </div>
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        {(['response', 'resolution'] as const).map((k) => (
          <section key={k} className="panel">
            <h2>Mean {k} time</h2>
            <strong>
              {times[k].mean == null
                ? 'Unavailable'
                : (times[k].mean / 60).toFixed(2) + ' min'}
            </strong>{' '}
            · n = {times[k].sample_size}
          </section>
        ))}
        <section className="panel">
          <h2>Accident hotspots · {points.length} cells</h2>
          {points.length ? (
            <MapContainer
              className="h-72 rounded-xl"
              bounds={latLngBounds(
                points.map((p) => [p.latitude, p.longitude]),
              )}
              boundsOptions={{ padding: [28, 28], maxZoom: 13 }}
            >
              <TileLayer
                url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                attribution="© OpenStreetMap contributors"
              />
              <HeatmapLayer hotspots={points} />
            </MapContainer>
          ) : (
            <p>No mapped incidents</p>
          )}
        </section>
        <Chart
          title="Severity"
          rows={Object.entries(summary.by_severity).map(([level, count]) => ({
            level,
            count,
          }))}
          field="level"
        />
        <Chart title="Hourly · IST" rows={hours.items} field="hour" />
        <Chart title="Daily · IST" rows={days.items} field="day" />
        <Chart title="Localities" rows={locations.items} field="location" />
        <Chart
          title="Incident source"
          rows={Object.entries(summary.by_source).map(([source, count]) => ({
            source,
            count,
          }))}
          field="source"
        />
      </div>
    </>
  )
}
export default function Analytics() {
  const [filters, apply] = useState<Filters>({ dataset: 'SYNTHETIC_DEMO' })
  const [error, setError] = useState('')
  return (
    <>
      <form
        className="panel"
        onSubmit={(e) => {
          e.preventDefault()
          const data = new FormData(e.currentTarget)
          const start = String(data.get('from')),
            end = String(data.get('through'))
          if (start && end && start > end) {
            setError('Choose an end date on or after the start date.')
            return
          }
          setError('')
          const values = Object.fromEntries(
            Object.keys(options)
              .filter((k) => data.get(k))
              .map((k) => [k, data.get(k)]),
          ) as Filters
          if (start) values.start_at = start + 'T00:00:00+05:30'
          if (end)
            values.end_at = new Date(
              Date.parse(end + 'T00:00:00+05:30') + 86400000,
            ).toISOString()
          apply(values)
        }}
      >
        <h2>Accident analytics</h2>
        <div className="row">
          {Object.entries(options).map(([key, values]) => (
            <label key={key}>
              {key.replaceAll('_', ' ')}
              <select name={key}>
                {key !== 'dataset' && <option value="">All</option>}
                {values.map((v) => (
                  <option key={v} value={v}>
                    {v.replaceAll('_', ' ')}
                  </option>
                ))}
              </select>
            </label>
          ))}
          <label>
            From
            <input type="date" name="from" />
          </label>
          <label>
            Through
            <input type="date" name="through" />
          </label>
          <button>Apply filters</button>
        </div>
        {error && <p role="alert">{error}</p>}
      </form>
      <Results key={JSON.stringify(filters)} filters={filters} />
    </>
  )
}

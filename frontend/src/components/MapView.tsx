import { useEffect, useMemo, useRef } from 'react'
import {
  MapContainer,
  TileLayer,
  Marker,
  Popup,
  Circle,
  useMap,
} from 'react-leaflet'
import L from 'leaflet'
import { HeatLayer } from 'leaflet.heat'
import { Crosshair, Navigation } from 'lucide-react'
import type { DashboardIncident } from '../services/fixtures/dashboardFixtures'
import type { GeolocationState } from '../hooks/useGeolocation'
import {
  createSeverityIcon,
  createUserLocationIcon,
} from '../utils/leafletIcons'

interface HotspotPoint {
  latitude: number
  longitude: number
  weight: number
}

interface MapViewProps {
  incidents: DashboardIncident[]
  selectedIncidentId: string | null
  onSelectIncident: (id: string) => void
  userLocation: GeolocationState
  hotspots?: HotspotPoint[]
}

function SelectedIncidentFlyer({
  selectedIncident,
}: {
  selectedIncident: DashboardIncident | null
}) {
  const map = useMap()

  useEffect(() => {
    if (selectedIncident) {
      map.flyTo(
        [selectedIncident.latitude, selectedIncident.longitude],
        14,
        { duration: 0.7 }
      )
    }
  }, [selectedIncident, map])

  return null
}

export function HeatmapLayer({ hotspots }: { hotspots: HotspotPoint[] }) {
  const map = useMap()

  useEffect(() => {
    if (!hotspots || hotspots.length === 0) return
    const latlngs: [number, number, number][] = hotspots.map((p) => [
      p.latitude,
      p.longitude,
      p.weight,
    ])
    const layer = new HeatLayer(latlngs, {
      max: hotspots.reduce((max,p)=>Math.max(max,p.weight),1),
      radius: 32,
      blur: 22,
      maxZoom: 12,
      gradient: {
        0.2: '#16a34a',
        0.5: '#facc15',
        0.8: '#ea580c',
        1.0: '#dc2626',
      },
    })
    if (!(layer instanceof L.Layer)) throw new Error("Incompatible Leaflet layer")
    layer.addTo(map)
    return () => {
      map.removeLayer(layer)
    }
  }, [hotspots, map])

  return null
}

export default function MapView({
  incidents,
  selectedIncidentId,
  onSelectIncident,
  userLocation,
  hotspots,
}: MapViewProps) {
  const mapRef = useRef<L.Map | null>(null)

  const selectedIncident = useMemo(
    () => incidents.find((item) => item.id === selectedIncidentId) || null,
    [incidents, selectedIncidentId]
  )

  const handleLocateMe = () => {
    mapRef.current?.flyTo(
      [userLocation.latitude, userLocation.longitude],
      15,
      { duration: 0.8 }
    )
  }

  return (
    <div className="relative h-full w-full overflow-hidden">
      <MapContainer
        center={[userLocation.latitude, userLocation.longitude]}
        zoom={13}
        scrollWheelZoom
        className="h-full w-full"
        ref={(instance) => {
          mapRef.current = instance
        }}
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />

        <SelectedIncidentFlyer selectedIncident={selectedIncident} />

        {hotspots && hotspots.length > 0 && (
          <HeatmapLayer hotspots={hotspots} />
        )}

        <Circle
          center={[userLocation.latitude, userLocation.longitude]}
          radius={Math.max(userLocation.accuracy, 35)}
          pathOptions={{
            color: '#2563eb',
            fillColor: '#3b82f6',
            fillOpacity: 0.14,
            weight: 1.5,
          }}
        />

        <Marker
          position={[userLocation.latitude, userLocation.longitude]}
          icon={createUserLocationIcon()}
        >
          <Popup>
            <div className="text-xs">
              <div className="font-semibold">Current Location (Demo GPS)</div>
              <div>
                {userLocation.latitude.toFixed(5)},{' '}
                {userLocation.longitude.toFixed(5)}
              </div>
              <div>Accuracy: ±{Math.round(userLocation.accuracy)} m</div>
            </div>
          </Popup>
        </Marker>

        {incidents.map((incident) => {
          const isSelected = incident.id === selectedIncidentId
          return (
            <Marker
              key={incident.id}
              position={[incident.latitude, incident.longitude]}
              icon={createSeverityIcon(incident.severity_level)}
              eventHandlers={{
                click: () => onSelectIncident(incident.id),
              }}
              zIndexOffset={isSelected ? 1000 : 0}
            >
              <Popup>
                <div className="space-y-0.5 text-xs">
                  <div className="font-bold">
                    {incident.incident_code} ({incident.severity_level})
                  </div>
                  <div>{incident.location_name}</div>
                  <div>Status: {incident.status}</div>
                  <div>Score: {incident.severity_score}/100</div>
                </div>
              </Popup>
            </Marker>
          )
        })}
      </MapContainer>

      <button
        type="button"
        onClick={handleLocateMe}
        className="absolute right-3 top-4 z-[1000] flex items-center gap-1.5 rounded-lg bg-white/95 px-3 py-2 text-xs font-semibold text-slate-800 shadow-md ring-1 ring-black/10 hover:bg-white"
        title="Recenter on my location"
      >
        <Crosshair className="h-4 w-4 text-blue-600" />
        Locate Me
      </button>

      <div className="absolute bottom-14 left-3 z-[1000] flex flex-wrap items-center gap-2 rounded-lg bg-slate-900/85 px-3 py-1.5 text-[11px] text-white shadow-md backdrop-blur-sm">
        <span className="inline-flex items-center gap-1 font-semibold text-emerald-300">
          <Navigation className="h-3 w-3" />
          GPS
        </span>
        <span>
          {userLocation.latitude.toFixed(5)}, {userLocation.longitude.toFixed(5)}
        </span>
        <span className="text-slate-300">
          ±{Math.round(userLocation.accuracy)}m
        </span>
        {userLocation.isFallback && (
          <span className="rounded bg-amber-500/95 px-1.5 py-0.5 font-semibold text-slate-950">
            Demo fallback location
          </span>
        )}
      </div>

      <div className="absolute bottom-3 left-3 z-[1000] flex flex-wrap items-center gap-3 rounded-lg bg-white/95 px-3 py-1.5 text-[11px] font-medium text-slate-700 shadow-md ring-1 ring-black/10">
        <span className="flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-full bg-red-600" />
          Critical
        </span>
        <span className="flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-full bg-orange-500" />
          High
        </span>
        <span className="flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
          Medium
        </span>
        <span className="flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-full bg-green-600" />
          Low
        </span>
        <span className="flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-full bg-blue-600" />
          Bystander
        </span>
        <span className="flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-full bg-purple-600" />
          Hospital
        </span>
      </div>
    </div>
  )
}
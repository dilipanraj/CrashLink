import { useEffect } from 'react'
import { useMap } from 'react-leaflet'
import L from 'leaflet'
import { HeatLayer } from 'leaflet.heat'

interface HotspotPoint {
  latitude: number
  longitude: number
  weight: number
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
      max: hotspots.reduce((max, p) => Math.max(max, p.weight), 1),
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
    if (!(layer instanceof L.Layer))
      throw new Error('Incompatible Leaflet layer')
    layer.addTo(map)
    return () => {
      map.removeLayer(layer)
    }
  }, [hotspots, map])

  return null
}

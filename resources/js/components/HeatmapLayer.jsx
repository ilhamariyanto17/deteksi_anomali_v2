import { useEffect } from 'react'
import { useMap } from 'react-leaflet'
import L from 'leaflet'
import 'leaflet.heat'

export default function HeatmapLayer({ points = [] }) {
  const map = useMap()

  useEffect(() => {
    if (!points.length) return undefined

    const heat = L.heatLayer(points, {
      radius: 28,
      blur: 22,
      maxZoom: 15,
      gradient: { 0.2: '#2563EB', 0.4: '#16A34A', 0.6: '#F59E0B', 0.8: '#EA580C', 1.0: '#DC2626' },
    }).addTo(map)

    return () => {
      map.removeLayer(heat)
    }
  }, [map, points])

  return null
}

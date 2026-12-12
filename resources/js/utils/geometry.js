// Konversi sederhana lat/lng ke meter (equirectangular) untuk
// menghitung luas poligon kecil (skala bidang tanah) secara wajar.
function toMeters([lat, lng], originLat) {
  const x = lng * 111320 * Math.cos((originLat * Math.PI) / 180)
  const y = lat * 110540
  return [x, y]
}

export function polygonAreaM2(latlngs) {
  if (latlngs.length < 3) return 0
  const originLat = latlngs[0][0]
  const pts = latlngs.map((p) => toMeters(p, originLat))
  let sum = 0
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i]
    const [x2, y2] = pts[(i + 1) % pts.length]
    sum += x1 * y2 - x2 * y1
  }
  return Math.abs(sum / 2)
}

export function midpoint(a, b) {
  return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
}

export function geojsonToLatLngs(geometry) {
  if (!geometry?.coordinates?.[0]) return []
  // GeoJSON = [lng, lat]; drop closing duplicate point
  const ring = geometry.coordinates[0]
  const withoutClosing = ring.length > 1 && ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1]
    ? ring.slice(0, -1)
    : ring
  return withoutClosing.map(([lng, lat]) => [lat, lng])
}

export function latLngsToGeojson(latlngs) {
  const ring = latlngs.map(([lat, lng]) => [lng, lat])
  ring.push(ring[0])
  return { type: 'Polygon', coordinates: [ring] }
}

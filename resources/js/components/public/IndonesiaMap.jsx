import { useEffect, useState, useMemo, useRef } from 'react'
import { MapContainer, TileLayer, Marker, Popup, Tooltip, useMap } from 'react-leaflet'
import L from 'leaflet'
import { ArrowLeft, Plus, Minus, Locate, Maximize2 } from 'lucide-react'
import { apiGet } from '../../api/client.js'
import { formatNumber } from '../../utils/format.js'

function clusterIcon(jumlah) {
  const size = jumlah > 40 ? 52 : jumlah > 20 ? 44 : 36
  return L.divIcon({
    className: '',
    html: `<div style="
      width:${size}px;height:${size}px;border-radius:50%;
      background:#2563EB;color:#fff;display:flex;align-items:center;justify-content:center;
      font-weight:700;font-size:${size > 40 ? 15 : 13}px;border:3px solid #ffffff;
      box-shadow:0 2px 8px rgba(0,0,0,.35)">${jumlah}</div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  })
}

function buildingIcon(active) {
  return L.divIcon({
    className: '',
    html: `<div style="
      width:30px;height:30px;border-radius:8px;
      background:${active ? '#DC2626' : '#0F1F3D'};display:flex;align-items:center;justify-content:center;
      border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.35)">
      <svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2">
        <path d="M3 21h18M5 21V7l7-4 7 4v14M9 9h1m4 0h1m-6 4h1m4 0h1m-6 4h1m4 0h1"/>
      </svg></div>`,
    iconSize: [30, 30],
    iconAnchor: [15, 15],
  })
}

function FlyTo({ target, zoom }) {
  const map = useMap()
  useEffect(() => {
    if (target) map.flyTo(target, zoom, { duration: 1.1 })
  }, [target, zoom, map])
  return null
}

function MapControls({ containerRef }) {
  const map = useMap()

  const toggleFullscreen = () => {
    const el = containerRef.current
    if (!el) return
    if (!document.fullscreenElement) el.requestFullscreen?.()
    else document.exitFullscreen?.()
  }

  const locate = () => {
    if (!navigator.geolocation) return
    navigator.geolocation.getCurrentPosition(
      (pos) => map.flyTo([pos.coords.latitude, pos.coords.longitude], 10, { duration: 1 }),
      () => {}
    )
  }

  return (
    <div className="absolute top-3 right-3 flex flex-col gap-1 bg-white rounded-lg shadow-card border border-slate-200 p-1 z-[400]">
      <button onClick={toggleFullscreen} title="Layar penuh" className="w-8 h-8 flex items-center justify-center hover:bg-slate-50 rounded text-slate-600">
        <Maximize2 size={15} />
      </button>
      <button onClick={() => map.zoomIn()} title="Perbesar" className="w-8 h-8 flex items-center justify-center hover:bg-slate-50 rounded text-slate-600">
        <Plus size={15} />
      </button>
      <button onClick={() => map.zoomOut()} title="Perkecil" className="w-8 h-8 flex items-center justify-center hover:bg-slate-50 rounded text-slate-600">
        <Minus size={15} />
      </button>
      <button onClick={locate} title="Lokasi saya" className="w-8 h-8 flex items-center justify-center hover:bg-slate-50 rounded text-slate-600">
        <Locate size={15} />
      </button>
    </div>
  )
}

const LEGEND = [
  { label: '> 50 Kantor', size: 14, color: '#2563EB' },
  { label: '21 - 50 Kantor', size: 11, color: '#2563EB' },
  { label: '11 - 20 Kantor', size: 9, color: '#2563EB' },
  { label: '\u2264 10 Kantor', size: 7, color: '#0F1F3D' },
]

export default function IndonesiaMap({ height = '560px', onSelectKantor }) {
  const [provinsiList, setProvinsiList] = useState([])
  const [selectedProvinsi, setSelectedProvinsi] = useState(null)
  const [kantorList, setKantorList] = useState([])
  const [flyTarget, setFlyTarget] = useState(null)
  const [flyZoom, setFlyZoom] = useState(5)
  const containerRef = useRef(null)

  useEffect(() => {
    apiGet('/publik/provinsi').then(setProvinsiList)
  }, [])

  const selectProvinsi = async (p) => {
    setSelectedProvinsi(p)
    setFlyTarget([p.lat, p.lng])
    setFlyZoom(9)
    const list = await apiGet('/publik/kantor', { provinsi_id: p.id })
    setKantorList(list)
  }

  const backToIndonesia = () => {
    setSelectedProvinsi(null)
    setKantorList([])
    setFlyTarget([-2.5, 118])
    setFlyZoom(5)
  }

  const markers = useMemo(() => {
    if (selectedProvinsi) return []
    return provinsiList
  }, [provinsiList, selectedProvinsi])

  return (
    <div ref={containerRef} className="relative rounded-xl overflow-hidden border border-slate-200 bg-white" style={{ height }}>
      <MapContainer center={[-2.5, 118]} zoom={5} minZoom={4} zoomControl={false} className="h-full w-full" scrollWheelZoom>
        <TileLayer attribution='&copy; OpenStreetMap contributors' url="/tiles/osm/{z}/{x}/{y}" />
        <FlyTo target={flyTarget} zoom={flyZoom} />
        <MapControls containerRef={containerRef} />

        {markers.map((p) => (
          <Marker
            key={p.id}
            position={[p.lat, p.lng]}
            icon={p.jumlah_kantor > 10 ? clusterIcon(p.jumlah_kantor) : buildingIcon(false)}
            eventHandlers={{ click: () => selectProvinsi(p) }}
          >
            <Tooltip direction="top" offset={[0, -10]} opacity={1} className="!bg-navy-900 !text-white !border-0 !rounded-lg !px-2.5 !py-1.5 !text-xs !font-medium">
              {p.nama} &middot; {formatNumber(p.jumlah_kantor)} kantor
            </Tooltip>
            <Popup>
              <div className="text-xs">
                <b>{p.nama}</b><br />
                {formatNumber(p.jumlah_kantor)} kantor &middot; {formatNumber(p.total_anomali)} anomali terdeteksi
              </div>
            </Popup>
          </Marker>
        ))}

        {kantorList.map((k) => (
          <Marker
            key={k.id}
            position={[k.lat, k.lng]}
            icon={buildingIcon(true)}
          >
            <Tooltip direction="top" offset={[0, -10]} opacity={1} className="!bg-navy-900 !text-white !border-0 !rounded-lg !px-2.5 !py-1.5 !text-xs !font-medium">
              {k.nama}
            </Tooltip>
            <Popup>
              <div className="text-xs">
                <b>{k.nama}</b><br />
                {formatNumber(k.total_bidang)} bidang &middot; {formatNumber(k.total_anomali)} anomali ({k.persentase_anomali}%)
                <br />
                <button
                  onClick={() => onSelectKantor?.(k)}
                  className="mt-1.5 text-blue-600 font-semibold underline"
                >
                  Lihat peta anomali &rarr;
                </button>
              </div>
            </Popup>
          </Marker>
        ))}
      </MapContainer>

      {selectedProvinsi && (
        <button
          onClick={backToIndonesia}
          className="absolute top-3 left-3 z-[400] flex items-center gap-1.5 bg-white shadow-card border border-slate-200 rounded-lg px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          <ArrowLeft size={14} /> {selectedProvinsi.nama}
        </button>
      )}

      <div className="absolute bottom-3 left-3 z-[400] bg-white shadow-card border border-slate-200 rounded-lg p-3">
        <p className="text-[11px] font-semibold text-slate-700 mb-2">Jumlah Kantor BPN</p>
        <ul className="space-y-1.5">
          {LEGEND.map((l) => (
            <li key={l.label} className="flex items-center gap-2 text-[11px] text-slate-600">
              <span className="rounded-full shrink-0" style={{ width: l.size, height: l.size, backgroundColor: l.color }} />
              {l.label}
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
import { useEffect, useMemo, useRef, useState } from 'react'
import { MapContainer, TileLayer, Marker, Popup, Tooltip, useMap } from 'react-leaflet'
import L from 'leaflet'
import { Plus, Minus, Locate, ZoomIn, ZoomOut, Loader2, ChevronRight } from 'lucide-react'
import { apiGet } from '../../api/client.js'
import { formatNumber } from '../../utils/format.js'

/**
 * Peta Beranda publik — drill-down jumlah BIDANG TANAH per wilayah:
 *
 *   1. Peta awal      : titik per PROVINSI.           Arahkan kursor -> nama + jumlah bidang tanah.
 *   2. Klik provinsi  : zoom, tampil titik KAB/KOTA milik provinsi itu (mis. Kota Cimahi).
 *                       Arahkan kursor -> nama + jumlah bidang tanah.
 *   3. Klik kab/kota  : zoom, tampil titik DESA/KELURAHAN milik kab/kota itu.
 *                       Arahkan kursor -> nama + jumlah bidang tanah.
 *
 * Angka TIDAK ditulis di titiknya — hanya muncul di tooltip saat kursor diarahkan.
 * Zoom out kembali satu level (pilihan provinsi/kab-kota ikut dilepas); zoom
 * manual tanpa klik tetap berganti level lewat ambang ZOOM_KABUPATEN/ZOOM_DESA
 * dan menampilkan semua wilayah di area terlihat.
 *
 * Data: GET /publik/sebaran-wilayah (PublikController::sebaranWilayah, dari tabel
 * ringkasan `ringkasan_wilayah`). Desa dimuat per area terlihat (bbox).
 */
export const ZOOM_KABUPATEN = 7
export const ZOOM_DESA = 11

const LEVEL_LABEL = {
  provinsi: 'Provinsi',
  kabupaten: 'Kabupaten/Kota',
  desa: 'Desa/Kelurahan',
}

/** Gaya titik per level (tanpa angka). */
const TITIK = {
  provinsi: { size: 24, color: '#1D4ED8' },
  kabupaten: { size: 20, color: '#2563EB' },
  desa: { size: 16, color: '#0F1F3D' },
}

function levelUntukZoom(zoom) {
  if (zoom >= ZOOM_DESA) return 'desa'
  if (zoom >= ZOOM_KABUPATEN) return 'kabupaten'
  return 'provinsi'
}

function titikIcon(level) {
  const { size, color } = TITIK[level]
  const dalam = Math.round(size / 3)
  return L.divIcon({
    className: '',
    html: `<div style="width:${size}px;height:${size}px;border-radius:50%;background:${color};border:3px solid #fff;
      box-shadow:0 2px 6px rgba(0,0,0,.4);display:flex;align-items:center;justify-content:center;cursor:pointer">
      <div style="width:${dalam}px;height:${dalam}px;border-radius:50%;background:#fff"></div></div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  })
}

function FlyTo({ target }) {
  const map = useMap()
  useEffect(() => {
    if (target) map.flyTo(target.center, target.zoom, { duration: 1.1 })
  }, [target, map])
  return null
}

/** Melaporkan zoom & area terlihat tiap kali peta selesai digeser/di-zoom (moveend mencakup zoomend). */
function ViewWatcher({ onView }) {
  const map = useMap()
  useEffect(() => {
    const kirim = () => onView({ zoom: Math.round(map.getZoom()), bounds: map.getBounds() })
    map.on('moveend', kirim)
    kirim()
    return () => map.off('moveend', kirim)
  }, [map, onView])
  return null
}

function MapControls({ onLocate }) {
  const map = useMap()
  const btn = 'w-8 h-8 flex items-center justify-center hover:bg-slate-50 rounded text-slate-600'
  return (
    <div className="absolute top-3 right-3 flex flex-col gap-1 bg-white rounded-lg shadow-card border border-slate-200 p-1 z-[400]">
      <button onClick={() => map.zoomIn()} title="Perbesar" className={btn}><Plus size={15} /></button>
      <button onClick={() => map.zoomOut()} title="Perkecil" className={btn}><Minus size={15} /></button>
      <button onClick={onLocate} title="Lokasi saya" className={btn}><Locate size={15} /></button>
    </div>
  )
}

/** Area yang diminta ke backend untuk level desa: area terlihat + 25% di tiap sisi, supaya geser sedikit tidak langsung memuat ulang. */
function bboxDenganMargin(bounds) {
  const s = bounds.getSouth(), n = bounds.getNorth(), w = bounds.getWest(), e = bounds.getEast()
  const dLat = (n - s) * 0.25
  const dLng = (e - w) * 0.25
  return { s: s - dLat, n: n + dLat, w: w - dLng, e: e + dLng }
}

function bboxMemuat(bbox, bounds) {
  return bbox.s <= bounds.getSouth() && bbox.n >= bounds.getNorth() && bbox.w <= bounds.getWest() && bbox.e >= bounds.getEast()
}

const NASIONAL = { center: [-2.5, 118], zoom: 5 }

export default function PetaSebaranWilayah({ height = '600px', search = '', tipe = 'checker' }) {
  const [view, setView] = useState({ zoom: 5, bounds: null })
  // Pilihan drill-down: provinsi/kab-kota yang diklik terakhir ({ kode, nama, lat, lng }).
  const [selProv, setSelProv] = useState(null)
  const [selKab, setSelKab] = useState(null)
  // Hasil terakhir per level; tiap isi membawa `tipe`, `induk` (& `bbox` untuk desa) supaya tahu kapan harus dimuat ulang.
  const [hasil, setHasil] = useState({})
  const hasilRef = useRef(hasil)
  hasilRef.current = hasil
  const [loading, setLoading] = useState(false)
  const [gagal, setGagal] = useState(false)
  const [fly, setFly] = useState(null)

  const level = levelUntukZoom(view.zoom)
  // Kode induk yang membatasi isi level ini (kab/kota milik provinsi terpilih, desa milik kab/kota terpilih).
  const induk = level === 'kabupaten' ? (selProv?.kode ?? '') : level === 'desa' ? (selKab?.kode ?? '') : ''

  // Zoom out melepas pilihan yang levelnya sudah ditinggalkan.
  useEffect(() => {
    if (level === 'provinsi') { setSelProv(null); setSelKab(null) }
    else if (level === 'kabupaten') setSelKab(null)
  }, [level])

  // Kunci area terlihat (dibulatkan) — hanya dipakai di level desa supaya efek pemuatan jalan lagi tiap peta digeser.
  const kunciArea = level === 'desa' && view.bounds
    ? [view.bounds.getSouth(), view.bounds.getWest(), view.bounds.getNorth(), view.bounds.getEast()].map((v) => v.toFixed(3)).join(',')
    : ''

  useEffect(() => {
    let batal = false
    const ada = hasilRef.current[level]
    const perluMuat = !ada
      || ada.tipe !== tipe
      || ada.induk !== induk
      || (level === 'desa' && view.bounds && !bboxMemuat(ada.bbox, view.bounds))
    if (!perluMuat) {
      // Pemuatan sebelumnya bisa saja dibatalkan di tengah jalan — pastikan indikator tidak nyangkut.
      setLoading(false)
      return undefined
    }
    if (level === 'desa' && !view.bounds) return undefined

    const tunda = setTimeout(async () => {
      setLoading(true)
      setGagal(false)
      try {
        const params = { level, tipe }
        if (level === 'kabupaten' && induk) params.provinsi = induk
        if (level === 'desa' && induk) params.kabupaten = induk
        let bbox = null
        if (level === 'desa') {
          bbox = bboxDenganMargin(view.bounds)
          params.bbox = [bbox.s, bbox.w, bbox.n, bbox.e].map((v) => v.toFixed(5)).join(',')
        }
        const res = await apiGet('/publik/sebaran-wilayah', params)
        if (!batal) setHasil((h) => ({ ...h, [level]: { ...res, tipe, induk, bbox } }))
      } catch {
        if (!batal) setGagal(true)
      } finally {
        if (!batal) setLoading(false)
      }
    }, level === 'desa' ? 300 : 0)

    return () => { batal = true; clearTimeout(tunda) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [level, tipe, induk, kunciArea])

  // Total nasional — dari respons level mana pun yang sudah dimuat untuk sumber data ini.
  const totalBidang = useMemo(() => {
    const r = Object.values(hasil).find((h) => h.tipe === tipe)
    return r?.total_bidang ?? null
  }, [hasil, tipe])

  const aktif = hasil[level]?.tipe === tipe && hasil[level]?.induk === induk ? hasil[level] : null
  const markers = aktif?.data ?? []
  const ikon = useMemo(() => titikIcon(level), [level])

  // Pencarian dari kotak cari di LandingBeranda: terbangkan peta ke wilayah pertama yang cocok.
  useEffect(() => {
    const q = search.trim()
    if (q.length < 3) return undefined
    let batal = false
    const tunda = setTimeout(async () => {
      try {
        const res = await apiGet('/publik/cari-wilayah', { q, tipe })
        const cocok = res?.data?.[0]
        if (batal || !cocok || !Number.isFinite(cocok.lat) || !Number.isFinite(cocok.lng)) return
        const zoom = cocok.tingkat === 'provinsi' ? ZOOM_KABUPATEN : cocok.tingkat === 'kabupaten' ? ZOOM_DESA : 14
        setFly({ center: [cocok.lat, cocok.lng], zoom })
      } catch {
        // pencarian gagal -> peta dibiarkan apa adanya
      }
    }, 500)
    return () => { batal = true; clearTimeout(tunda) }
  }, [search, tipe])

  // Klik titik provinsi / kab-kota = pilih lalu zoom ke level berikutnya.
  const klikTitik = (m) => {
    if (level === 'provinsi') {
      setSelProv(m)
      setSelKab(null)
      setFly({ center: [m.lat, m.lng], zoom: ZOOM_KABUPATEN + 1 })
    } else if (level === 'kabupaten') {
      setSelKab(m)
      setFly({ center: [m.lat, m.lng], zoom: ZOOM_DESA + 1 })
    }
  }

  const keIndonesia = () => { setSelProv(null); setSelKab(null); setFly({ ...NASIONAL }) }
  const keProvinsi = () => { if (selProv) { setSelKab(null); setFly({ center: [selProv.lat, selProv.lng], zoom: ZOOM_KABUPATEN + 1 }) } }

  const petunjuk = level === 'provinsi'
    ? { icon: ZoomIn, teks: 'Klik sebuah provinsi untuk melihat kabupaten/kota-nya' }
    : level === 'kabupaten'
      ? { icon: ZoomIn, teks: 'Klik sebuah kabupaten/kota untuk melihat desa/kelurahan-nya' }
      : { icon: ZoomOut, teks: 'Perkecil peta untuk kembali ke tampilan kabupaten/kota' }
  const PetunjukIcon = petunjuk.icon

  return (
    <div className="relative rounded-xl overflow-hidden border border-slate-200 bg-white" style={{ height }}>
      <MapContainer center={NASIONAL.center} zoom={NASIONAL.zoom} minZoom={4} zoomControl={false} className="h-full w-full" scrollWheelZoom>
        <TileLayer attribution="&copy; OpenStreetMap contributors" url="/tiles/osm/{z}/{x}/{y}" />
        <FlyTo target={fly} />
        <ViewWatcher onView={setView} />
        <MapControls onLocate={() => {
          if (!navigator.geolocation) return
          navigator.geolocation.getCurrentPosition((pos) => {
            setFly({ center: [pos.coords.latitude, pos.coords.longitude], zoom: 10 })
          }, () => {})
        }} />

        {markers.map((m) => (
          <Marker
            key={`${level}-${m.kode}-${m.nama}`}
            position={[m.lat, m.lng]}
            icon={ikon}
            eventHandlers={{ click: () => klikTitik(m) }}
          >
            {/* Muncul saat kursor diarahkan ke titik: nama + jumlah bidang tanah. */}
            <Tooltip direction="top" offset={[0, -(TITIK[level].size / 2)]} opacity={1} className="!bg-navy-900 !text-white !border-0 !rounded-lg !px-3 !py-2 !text-xs">
              <div className="font-semibold">{level === 'provinsi' ? `Provinsi ${m.nama}` : m.nama}</div>
              {level === 'desa' && (m.kecamatan || m.kabupaten) && (
                <div className="text-slate-300 text-[11px]">
                  {[m.kecamatan && `Kec. ${m.kecamatan}`, m.kabupaten].filter(Boolean).join(', ')}
                </div>
              )}
              <div className="mt-0.5"><b>{formatNumber(m.total_bidang)}</b> bidang tanah</div>
            </Tooltip>
            {level === 'desa' && (
              <Popup>
                <div className="text-xs">
                  <b>{m.nama}</b><br />
                  {(m.kecamatan || m.kabupaten) && (
                    <span className="text-slate-500">
                      {[m.kecamatan && `Kec. ${m.kecamatan}`, m.kabupaten].filter(Boolean).join(', ')}
                      <br />
                    </span>
                  )}
                  {formatNumber(m.total_bidang)} bidang tanah &middot; {formatNumber(m.total_anomali)} anomali
                </div>
              </Popup>
            )}
          </Marker>
        ))}
      </MapContainer>

      {/* Level saat ini + jejak drill-down (Indonesia > Provinsi > Kab/Kota), bisa diklik untuk kembali */}
      <div className="absolute top-3 left-3 z-[400] bg-white shadow-card border border-slate-200 rounded-lg p-3 max-w-[260px]">
        <p className="text-[10px] uppercase tracking-wide text-slate-400 font-semibold">Tampilan per</p>
        <p className="text-sm font-bold text-slate-800 leading-tight">{LEVEL_LABEL[level]}</p>
        {(selProv || selKab) && (
          <div className="mt-2 flex flex-wrap items-center gap-0.5 text-[11px]">
            <button onClick={keIndonesia} className="text-blue-600 hover:underline">Indonesia</button>
            {selProv && (
              <>
                <ChevronRight size={11} className="text-slate-400" />
                {selKab
                  ? <button onClick={keProvinsi} className="text-blue-600 hover:underline">{selProv.nama}</button>
                  : <span className="text-slate-700 font-medium">{selProv.nama}</span>}
              </>
            )}
            {selKab && (
              <>
                <ChevronRight size={11} className="text-slate-400" />
                <span className="text-slate-700 font-medium">{selKab.nama}</span>
              </>
            )}
          </div>
        )}
      </div>

      <div className="absolute bottom-3 left-3 z-[400] flex flex-col gap-2 items-start max-w-[calc(100%-1.5rem)]">
        {gagal && (
          <span className="bg-white shadow-card border border-red-200 rounded-lg px-3 py-2 text-red-600 font-medium text-xs">
            Data peta gagal dimuat. Coba geser atau perbesar peta lagi.
          </span>
        )}
        {aktif?.terpotong && (
          <span className="bg-white shadow-card border border-amber-200 rounded-lg px-3 py-2 text-amber-700 font-medium text-xs">
            Menampilkan 3.000 desa dengan bidang tanah terbanyak di area ini &mdash; perbesar peta untuk melihat sisanya.
          </span>
        )}
        <span className="bg-white shadow-card border border-slate-200 rounded-lg px-3 py-2 flex items-center gap-1.5 text-blue-700 font-medium text-xs">
          {loading ? <Loader2 size={13} className="animate-spin" /> : <PetunjukIcon size={13} />}
          {loading ? 'Memuat data wilayah\u2026' : petunjuk.teks}
        </span>
        <div className="bg-white shadow-card border border-slate-200 rounded-lg p-3 flex gap-4">
          <div className="leading-tight">
            <p className="text-[10px] text-slate-500">Total Bidang Tanah</p>
            <p className="text-sm font-bold text-slate-800">{totalBidang === null ? '-' : formatNumber(totalBidang)}</p>
          </div>
          <div className="leading-tight">
            <p className="text-[10px] text-slate-500">{LEVEL_LABEL[level]} Ditampilkan</p>
            <p className="text-sm font-bold text-slate-800">{aktif ? formatNumber(markers.length) : '-'}</p>
          </div>
        </div>
      </div>
    </div>
  )
}

import { useEffect, useMemo, useRef, useState } from 'react'
import { MapContainer, TileLayer, Marker, Popup, Tooltip, useMap } from 'react-leaflet'
import L from 'leaflet'
import { ArrowLeft, Plus, Minus, Locate, ZoomIn, Building2, FolderOpen } from 'lucide-react'
import { apiGet } from '../../api/client.js'
import { formatNumber } from '../../utils/format.js'

/** Zoom minimum sebelum pin project satuan (per dataset) dimunculkan di atas marker kantah — lihat catatan bawah peta pada gambar referensi ("Zoom in hingga level 18-19 ..."), diturunkan ke 12 di sini karena skala data kita per-kantah (bukan per-bidang). */
const ZOOM_TAMPILKAN_PROJECT = 12
/** Zoom tujuan (flyTo) begitu marker Kantah diklik — SENGAJA di atas
 *  ZOOM_TAMPILKAN_PROJECT (bukan di bawahnya seperti sebelumnya) supaya
 *  begitu diklik, bubble jumlah project ("15" dst) LANGSUNG berganti jadi
 *  pin-pin project satuan tanpa perlu zoom manual lagi — persis seperti
 *  marker cluster peta pada umumnya (klik = "pecah", zoom out = kembali
 *  jadi cluster). */
const ZOOM_FOKUS_KANTAH = 13

/** Ambang jumlah project -> ukuran & warna marker kantah, SAMA seperti kartu legenda "Jumlah Project" pada gambar referensi. */
const AMBANG_MARKER = [
  { min: 21, size: 40, color: '#1D4ED8', label: '> 20 Project' },
  { min: 11, size: 34, color: '#2563EB', label: '11 - 20 Project' },
  { min: 6, size: 29, color: '#60A5FA', label: '6 - 10 Project' },
  { min: 0, size: 24, color: '#93C5FD', label: '\u2264 5 Project' },
]

function ambangUntuk(jumlah) {
  return AMBANG_MARKER.find((a) => jumlah >= a.min) ?? AMBANG_MARKER[AMBANG_MARKER.length - 1]
}

/** Jarak (derajat) di bawah ini 2 pin project dianggap "menumpuk di titik yang sama" dan perlu disebar — ±45m di ekuator, cukup untuk centroid project yang identik/berdekatan (mis. hasil generate dummy). */
const AMBANG_TUMPUK_DERAJAT = 0.00045
/** Jarak sebar (derajat) antar pin yang tadinya menumpuk — cukup renggang supaya masing-masing tetap bisa diklik sendiri-sendiri & KELIHATAN terpisah di level zoom fokus Kantah (≈278m, lihat ZOOM_FOKUS_KANTAH). */
const RADIUS_SEBAR_DERAJAT = 0.0025

/**
 * Mengelompokkan pin project yang lokasinya (nyaris) sama, lalu menyebarnya
 * melingkar kecil di sekitar titik itu dan memberi nomor urut (1, 2, 3, ...)
 * — dipakai karena beberapa project dalam satu Kantah sering punya centroid
 * identik/sangat berdekatan, sehingga sebelumnya pin-pinnya numpuk persis
 * dan hanya pin paling atas yang bisa diklik. Pin yang memang sudah
 * berjauhan dari yang lain TIDAK disentuh (nomorTumpuk tetap null).
 */
function sebarPinBertumpuk(pins) {
  const dipakai = new Array(pins.length).fill(false)
  const hasil = []

  for (let i = 0; i < pins.length; i++) {
    if (dipakai[i]) continue
    const kelompok = [i]
    dipakai[i] = true
    for (let j = i + 1; j < pins.length; j++) {
      if (dipakai[j]) continue
      if (Math.hypot(pins[i].lat - pins[j].lat, pins[i].lng - pins[j].lng) < AMBANG_TUMPUK_DERAJAT) {
        kelompok.push(j)
        dipakai[j] = true
      }
    }

    if (kelompok.length === 1) {
      hasil.push({ ...pins[i], nomorTumpuk: null })
      continue
    }

    const pusatLat = kelompok.reduce((s, k) => s + pins[k].lat, 0) / kelompok.length
    const koreksiLng = Math.cos((pusatLat * Math.PI) / 180) || 1
    kelompok.forEach((k, idx) => {
      const sudut = (2 * Math.PI * idx) / kelompok.length
      hasil.push({
        ...pins[k],
        lat: pins[k].lat + RADIUS_SEBAR_DERAJAT * Math.sin(sudut),
        lng: pins[k].lng + (RADIUS_SEBAR_DERAJAT / koreksiLng) * Math.cos(sudut),
        nomorTumpuk: idx + 1,
      })
    })
  }

  return hasil
}

function kantahIcon(jumlahProject, active) {
  const a = ambangUntuk(jumlahProject)
  const size = active ? a.size + 6 : a.size
  return L.divIcon({
    className: '',
    html: `<div style="
      width:${size}px;height:${size}px;border-radius:50%;
      background:${active ? '#DC2626' : a.color};color:#fff;display:flex;align-items:center;justify-content:center;
      font-weight:700;font-size:${size > 32 ? 13 : 11}px;border:3px solid #ffffff;
      box-shadow:0 2px 8px rgba(0,0,0,.35)">${jumlahProject}</div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  })
}

/** `nomor`: dari sebarPinBertumpuk() — kalau diisi, tempel badge angka kecil di pojok pin supaya project yang tadinya numpuk di satu titik bisa dibedakan ("1", "2", dst) begitu disebar. `active`: pin project yang sedang dipilih (diklik) — dibesarkan & diberi warna merah, senada dengan marker Kantah aktif (lihat kantahIcon), supaya jelas project mana yang datanya sedang tampil di panel "Ringkasan Bidang Tanah". */
function projectIcon(nomor, active = false) {
  const badge = nomor
    ? `<div style="position:absolute;top:-5px;right:-5px;width:15px;height:15px;border-radius:50%;
        background:#DC2626;color:#fff;font-size:9px;font-weight:700;display:flex;align-items:center;
        justify-content:center;border:1.5px solid #fff;box-shadow:0 1px 3px rgba(0,0,0,.4)">${nomor}</div>`
    : ''
  const size = active ? 28 : 22
  return L.divIcon({
    className: '',
    html: `<div style="position:relative;width:${size}px;height:${size}px;border-radius:6px;
      background:${active ? '#DC2626' : '#0F1F3D'};display:flex;align-items:center;justify-content:center;
      border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.35)">
      <svg xmlns="http://www.w3.org/2000/svg" width="${active ? 14 : 11}" height="${active ? 14 : 11}" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.5">
        <path d="M3 21h18M5 21V7l7-4 7 4v14M9 9h1m4 0h1m-6 4h1m4 0h1m-6 4h1m4 0h1"/>
      </svg>${badge}</div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  })
}

function FlyTo({ target, zoom }) {
  const map = useMap()
  useEffect(() => {
    if (target) map.flyTo(target, zoom, { duration: 1.1 })
  }, [target, zoom, map])
  return null
}

/** Melacak level zoom saat ini supaya pin project satuan hanya muncul begitu user memang sudah zoom cukup dekat (lihat ZOOM_TAMPILKAN_PROJECT), dan mengabari parent kalau map di-drag/di-zoom sampai keluar dari area kantah terpilih. */
function ZoomWatcher({ onZoomChange }) {
  const map = useMap()
  useEffect(() => {
    const handler = () => onZoomChange(map.getZoom())
    map.on('zoomend', handler)
    onZoomChange(map.getZoom())
    return () => map.off('zoomend', handler)
  }, [map, onZoomChange])
  return null
}

function MapControls({ onLocate }) {
  const map = useMap()
  return (
    <div className="absolute top-3 right-3 flex flex-col gap-1 bg-white rounded-lg shadow-card border border-slate-200 p-1 z-[400]">
      <button onClick={() => map.zoomIn()} title="Perbesar" className="w-8 h-8 flex items-center justify-center hover:bg-slate-50 rounded text-slate-600">
        <Plus size={15} />
      </button>
      <button onClick={() => map.zoomOut()} title="Perkecil" className="w-8 h-8 flex items-center justify-center hover:bg-slate-50 rounded text-slate-600">
        <Minus size={15} />
      </button>
      <button onClick={onLocate} title="Lokasi saya" className="w-8 h-8 flex items-center justify-center hover:bg-slate-50 rounded text-slate-600">
        <Locate size={15} />
      </button>
    </div>
  )
}

/**
 * Peta "Sebaran Kantor Pertanahan (Perkantah) BPN" — data ASLI dari tabel
 * kantah/shp_datasets (lihat PublikController::sebaranKantah), BUKAN dummy.
 * Marker = satu Kantah, angkanya = jumlah project (dataset) miliknya. Begitu
 * marker diklik atau peta di-zoom cukup dekat, pin project satuan (per
 * dataset, dihitung dari centroid bidang tanahnya) ikut dimunculkan, dan
 * `onSelectKantah` dipanggil supaya panel ringkasan di sebelah kanan
 * (LandingBeranda) ikut berpindah ke data kantah itu. Begitu pin project
 * satuan sudah tampil, mengklik salah satunya memanggil `onSelectProject`
 * supaya panel yang sama menyempit lagi ke SATU project itu saja (lihat
 * pilihProject di bawah) — TANPA mengubah zoom peta lagi, karena "melihatkan
 * semua project" sudah selesai di langkah klik Kantah sebelumnya.
 */
export default function PetaSebaranKantah({ height = '600px', search = '', tipe = 'checker', onSelectKantah, onSelectProject, onTotals }) {
  const [kantahList, setKantahList] = useState([])
  const [totals, setTotals] = useState({ total_perkantah: 0, total_project: 0 })
  const [loading, setLoading] = useState(true)
  const [selectedKantah, setSelectedKantah] = useState(null)
  const [projectPins, setProjectPins] = useState([])
  const [selectedProjectId, setSelectedProjectId] = useState(null)
  const [zoom, setZoom] = useState(5)
  const [flyTarget, setFlyTarget] = useState(null)
  const [flyZoom, setFlyZoom] = useState(5)

  // Dimuat ulang tiap kali dropdown "Sumber Data" (checker/validator)
  // berubah — lihat LandingBeranda.jsx#tipeData & PublikController::
  // modelFiturUntukTipe(). Kantah yang sedang dipilih ikut disegarkan
  // (pilihKantah dipanggil lagi) supaya panel kanan & pin project-nya juga
  // ikut berpindah tipe, bukan cuma marker Kantah di peta.
  useEffect(() => {
    let mounted = true
    setLoading(true)
    apiGet('/publik/sebaran-kantah', { tipe }).then((res) => {
      if (!mounted) return
      setKantahList(res.kantah ?? [])
      const t = { total_perkantah: res.total_perkantah ?? 0, total_project: res.total_project ?? 0 }
      setTotals(t)
      onTotals?.(t)
    }).catch(() => {}).finally(() => { if (mounted) setLoading(false) })
    return () => { mounted = false }
  }, [tipe]) // eslint-disable-line react-hooks/exhaustive-deps

  const pilihKantah = async (k) => {
    setSelectedKantah(k)
    onSelectKantah?.(k)
    // Ganti kantah -> pilihan project sebelumnya (kalau ada) sudah tidak
    // relevan lagi, kembalikan panel ringkasan ke level kantah ini dulu.
    setSelectedProjectId(null)
    onSelectProject?.(null)
    setFlyTarget([k.lat, k.lng])
    setFlyZoom(Math.max(ZOOM_FOKUS_KANTAH, zoom))
    try {
      const res = await apiGet('/publik/project-markers', { kantah_id: k.id, tipe })
      setProjectPins(res.data ?? [])
    } catch {
      setProjectPins([])
    }
  }

  /** Klik satu pin project (setelah "pecah" dari bubble Kantah) — HANYA
   *  menyempitkan panel "Ringkasan Bidang Tanah" ke project itu (lewat
   *  `onSelectProject`), peta TIDAK di-flyTo lagi karena areanya sudah
   *  kelihatan penuh sejak klik Kantah. */
  const pilihProject = (p) => {
    setSelectedProjectId(p.dataset_id)
    onSelectProject?.(p)
  }

  // Begitu tipe data berubah SAAT sebuah Kantah sedang dipilih, muat ulang
  // pin project-nya juga (bukan cuma daftar Kantah di atas).
  useEffect(() => {
    if (selectedKantah) pilihKantah(selectedKantah)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tipe])

  const kembaliNasional = () => {
    setSelectedKantah(null)
    setProjectPins([])
    setSelectedProjectId(null)
    onSelectKantah?.(null)
    onSelectProject?.(null)
    setFlyTarget([-2.5, 118])
    setFlyZoom(5)
  }

  // Pencarian: input teks dari parent (Topbar section) -> cari kantah yang
  // cocok nama/wilayahnya, terbangkan (flyTo) ke situ. Tidak otomatis
  // "memilih" kantah (panel kanan tidak berubah) sampai user benar-benar
  // klik markernya, supaya tidak mengejutkan.
  useEffect(() => {
    if (!search.trim()) return
    const q = search.trim().toLowerCase()
    const match = kantahList.find((k) => k.nama?.toLowerCase().includes(q) || k.wilayah?.toLowerCase().includes(q))
    if (match?.lat != null && match?.lng != null) {
      setFlyTarget([match.lat, match.lng])
      setFlyZoom(9)
    }
  }, [search]) // eslint-disable-line react-hooks/exhaustive-deps

  const markersDenganLokasi = useMemo(
    () => kantahList.filter((k) => Number.isFinite(k.lat) && Number.isFinite(k.lng)),
    [kantahList]
  )

  const tampilkanProjectPins = selectedKantah && zoom >= ZOOM_TAMPILKAN_PROJECT
  // Pin yang numpuk di titik yang (nyaris) sama disebar & diberi nomor di
  // sini, HANYA dihitung ulang saat daftar pin project-nya berubah (lihat
  // sebarPinBertumpuk() di atas).
  const projectPinsUntukPeta = useMemo(() => sebarPinBertumpuk(projectPins), [projectPins])

  const containerRef = useRef(null)

  return (
    <div ref={containerRef} className="relative rounded-xl overflow-hidden border border-slate-200 bg-white" style={{ height }}>
      {loading ? (
        <div className="h-full w-full flex items-center justify-center text-slate-400 text-xs">Memuat peta sebaran kantah…</div>
      ) : (
        <MapContainer center={[-2.5, 118]} zoom={5} minZoom={4} zoomControl={false} className="h-full w-full" scrollWheelZoom>
          <TileLayer attribution='&copy; OpenStreetMap contributors' url="/tiles/osm/{z}/{x}/{y}" />
          <FlyTo target={flyTarget} zoom={flyZoom} />
          <ZoomWatcher onZoomChange={setZoom} />
          <MapControls onLocate={() => {
            if (!navigator.geolocation) return
            navigator.geolocation.getCurrentPosition((pos) => {
              setFlyTarget([pos.coords.latitude, pos.coords.longitude])
              setFlyZoom(10)
            }, () => {})
          }} />

          {markersDenganLokasi
            // Bubble Kantah yang sedang dipilih disembunyikan begitu pin
            // project satuannya sudah tampil (tampilkanProjectPins) — supaya
            // benar-benar "berganti" jadi titik-titik project, bukan
            // numpuk berdampingan. Kantah LAIN (kalau kebetulan masih
            // kelihatan di layar) tetap digambar seperti biasa.
            .filter((k) => !(tampilkanProjectPins && selectedKantah?.id === k.id))
            .map((k) => (
            <Marker
              key={k.id}
              position={[k.lat, k.lng]}
              icon={kantahIcon(k.jumlah_project, selectedKantah?.id === k.id)}
              eventHandlers={{ click: () => pilihKantah(k) }}
            >
              <Tooltip direction="top" offset={[0, -10]} opacity={1} className="!bg-navy-900 !text-white !border-0 !rounded-lg !px-2.5 !py-1.5 !text-xs !font-medium">
                {k.nama} &middot; {formatNumber(k.jumlah_project)} project
              </Tooltip>
              <Popup>
                <div className="text-xs">
                  <b>{k.nama}</b><br />
                  {k.wilayah && <span className="text-slate-500">{k.wilayah}<br /></span>}
                  {formatNumber(k.jumlah_project)} project &middot; {formatNumber(k.total_bidang)} bidang tanah
                  <br />
                  {formatNumber(k.total_anomali)} bidang anomali terdeteksi
                </div>
              </Popup>
            </Marker>
          ))}

          {tampilkanProjectPins && projectPinsUntukPeta.map((p) => (
            <Marker
              key={p.dataset_id}
              position={[p.lat, p.lng]}
              icon={projectIcon(p.nomorTumpuk, selectedProjectId === p.dataset_id)}
              eventHandlers={{ click: () => pilihProject(p) }}
            >
              <Tooltip direction="top" offset={[0, -8]} opacity={1} className="!bg-navy-900 !text-white !border-0 !rounded-lg !px-2.5 !py-1.5 !text-xs !font-medium">
                {p.nomorTumpuk ? `${p.nomorTumpuk}. ${p.nama}` : p.nama}
              </Tooltip>
              <Popup>
                <div className="text-xs">
                  <b>{p.nomorTumpuk ? `${p.nomorTumpuk}. ` : ''}{p.nama}</b><br />
                  {formatNumber(p.jumlah_fitur)} bidang tanah &middot; {formatNumber(p.jumlah_anomali)} anomali
                  <br />
                  {/* <span className="text-blue-600">Klik pin untuk lihat ringkasan project ini &rarr;</span> */}
                </div>
              </Popup>
            </Marker>
          ))}
        </MapContainer>
      )}

      {selectedKantah && (
        <button
          onClick={() => {
            // Project sedang dipilih -> tombol "kembali" cukup melepas
            // pilihan project itu dulu (tetap di level Kantah, pin-pin
            // project lain masih kelihatan). Belum ada project dipilih ->
            // baru benar-benar kembali ke peta nasional.
            if (selectedProjectId) {
              setSelectedProjectId(null)
              onSelectProject?.(null)
            } else {
              kembaliNasional()
            }
          }}
          className="absolute top-3 left-3 z-[400] flex items-center gap-1.5 bg-white shadow-card border border-slate-200 rounded-lg px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          <ArrowLeft size={14} />
          {selectedProjectId
            ? `${selectedKantah.nama} \u203a ${projectPinsUntukPeta.find((p) => p.dataset_id === selectedProjectId)?.nama ?? 'Project'}`
            : selectedKantah.nama}
        </button>
      )}

      {!selectedKantah && (
        <div className="absolute top-3 left-3 z-[400] bg-white shadow-card border border-slate-200 rounded-lg p-3">
          <p className="text-[11px] font-semibold text-slate-700 mb-2">Jumlah Project</p>
          <ul className="space-y-1.5">
            {AMBANG_MARKER.map((a) => (
              <li key={a.label} className="flex items-center gap-2 text-[11px] text-slate-600">
                <span className="rounded-full shrink-0" style={{ width: 10, height: 10, backgroundColor: a.color }} />
                {a.label}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="absolute bottom-3 left-3 z-[400] flex flex-col gap-2 items-start">
        {selectedKantah && !tampilkanProjectPins && (
          <span className="bg-white shadow-card border border-slate-200 rounded-lg px-3 py-2 flex items-center gap-1.5 text-blue-700 font-medium text-xs">
            <ZoomIn size={13} /> Perbesar peta untuk melihat project di {selectedKantah.nama}
          </span>
        )}
        <div className="bg-white shadow-card border border-slate-200 rounded-lg p-3 flex gap-4">
          <div className="flex items-center gap-2">
            <span className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center shrink-0"><Building2 size={16} /></span>
            <div className="leading-tight">
              <p className="text-[10px] text-slate-500">Total Perkantah</p>
              <p className="text-sm font-bold text-slate-800">{formatNumber(totals.total_perkantah)}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-8 h-8 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center shrink-0"><FolderOpen size={16} /></span>
            <div className="leading-tight">
              <p className="text-[10px] text-slate-500">Total Project</p>
              <p className="text-sm font-bold text-slate-800">{formatNumber(totals.total_project)}</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
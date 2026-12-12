import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { MapContainer, TileLayer, WMSTileLayer, ScaleControl, useMap } from 'react-leaflet'
import {
  GitCompareArrows, UploadCloud, Trash2, Loader2, Search, ChevronLeft, ChevronRight,
  CheckCircle2, AlertTriangle, Info, X, FileArchive, History, FolderOpen, FileCheck,
} from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import IndikatorLangkah from '../../components/IndikatorLangkah.jsx'
import InfoTip from '../../components/InfoTip.jsx'
import Slot from '../../components/SlotUnggah.jsx'
import PilihanCari from '../../components/PilihanCari.jsx'
import { useAuth } from '../../auth/AuthContext.jsx'
import { http } from '../../api/client.js'
import { formatNumber, formatPercent } from '../../utils/format.js'

/**
 * Perbandingan Data Sebelum vs Sesudah Cleansing — alur:
 *  1. Dua dropdown: "Data sebelum cleansing" (SHP project yang sudah ada di sistem = shp_features, atau
 *     opsi "Unggah SHP" bila belum ada -> disimpan SEMENTARA berkode token) dan "Data sesudah cleansing"
 *     (hasil impor "Data Cleansing" = shp_persil_cleansing).
 *  2. Klik "Bandingkan" -> backend mencocokkan (NIB dulu, lalu irisan geometri/IoU).
 *  3. Lihat ringkasan, peta kiri (sebelum cleansing) vs kanan (cleansing), dan daftar bidang.
 *  4. Sisi sebelum cleansing muncul di "Riwayat perbandingan" (bagian paling bawah) dan bisa dibuka lagi
 *     tanpa mengulang, tetapi hanya SEMENTARA: otomatis terhapus 120 menit (2 jam) setelah dibuat
 *     (backend: pembanding:bersihkan tiap menit; kolom kedaluwarsa_pada).
 * Data project (shp_features) dan data cleansing (shp_persil_cleansing) TIDAK pernah diubah.
 * Endpoint: /pembanding/* (PerbandinganDataLamaController).
 */

const LANGKAH = ['Pilih Metode', 'Upload & Konfigurasi', 'Proses', 'Hasil']
// Checker/operator membuka halaman ini langsung dari menu Perbandingan (tanpa wizard Validasi), jadi tanpa langkah "Pilih Metode".
const LANGKAH_MANDIRI = LANGKAH.slice(1)
const JUDUL_LANGKAH = {
  konfigurasi: 'Upload & Konfigurasi',
  proses: 'Proses',
  hasil: 'Hasil – Sebelum dan Sesudah Cleansing',
}

const KUNCI_TOKEN = 'pembanding_token'
const TIMEOUT_PANJANG = 30 * 60 * 1000

const simpanToken = (t) => { try { t ? sessionStorage.setItem(KUNCI_TOKEN, t) : sessionStorage.removeItem(KUNCI_TOKEN) } catch { /* abaikan */ } }
const bacaToken = () => { try { return sessionStorage.getItem(KUNCI_TOKEN) } catch { return null } }

const pesanError = (e, cadangan) => e?.response?.data?.message
  || e?.response?.data?.errors?.file?.[0]
  || e?.response?.data?.errors?.dataset_id?.[0]
  || cadangan

// Kategori per jenis anomali (kolom di tabel ringkasan) — nilai = parameter `kategori` backend.
const KOLOM_KATEGORI = [
  { key: 'lama_total', label: 'Jumlah anomali', kategori: null, tebal: true, grup: 'lama', tip: 'Jumlah bidang beranomali jenis ini pada data sebelum cleansing' },
  { key: 'diperbaiki', label: 'Telah diperbaiki', kategori: 'diperbaiki', warna: 'text-emerald-700', grup: 'lama', tip: 'Sebelumnya anomali, saat ini sudah tidak anomali' },
  { key: 'masih', label: 'Masih anomali', kategori: 'masih', warna: 'text-amber-700', grup: 'lama', tip: 'Sebelumnya anomali, saat ini masih anomali' },
  { key: 'hilang_anomali', label: 'Bidang tidak ditemukan', kategori: 'hilang_anomali', warna: 'text-slate-600', grup: 'lama', tip: 'Sebelumnya anomali, saat ini bidang tidak ditemukan pada data sesudah cleansing' },
  { key: 'baru_muncul', label: 'Anomali baru', kategori: 'baru_muncul', warna: 'text-red-700', grup: 'baru', tip: 'Sebelumnya tidak anomali, saat ini anomali' },
  { key: 'baru_tanpa_pasangan', label: 'Bidang baru beranomali', kategori: 'baru_tanpa_pasangan', warna: 'text-red-700', grup: 'baru', tip: 'Bidang yang tidak terdapat pada data sebelum cleansing dan beranomali pada data sesudah cleansing' },
  { key: 'baru_total', label: 'Jumlah anomali', kategori: null, tebal: true, grup: 'baru', tip: 'Jumlah bidang beranomali jenis ini pada data sesudah cleansing' },
]

const STATUS_BIDANG = [
  { key: 'tetap', label: 'Tidak berubah', cls: 'bg-emerald-50 text-emerald-700 ring-emerald-200' },
  { key: 'berubah', label: 'Bentuk berubah', cls: 'bg-amber-50 text-amber-700 ring-amber-200' },
  { key: 'hilang', label: 'Tidak ada di sesudah cleansing', cls: 'bg-slate-100 text-slate-600 ring-slate-200' },
  { key: 'baru', label: 'Hanya di sesudah cleansing', cls: 'bg-blue-50 text-blue-700 ring-blue-200' },
]
const statusCls = (s) => STATUS_BIDANG.find((x) => x.key === s)?.cls || 'bg-slate-100 text-slate-600 ring-slate-200'
const statusLabel = (s) => STATUS_BIDANG.find((x) => x.key === s)?.label || s

const escCql = (v) => String(v).replace(/'/g, "''")

/** Teks sisa waktu sampai `iso` ("1 jam 25 menit", "7 menit", "kurang dari 1 menit"); null bila sudah lewat. */
function sisaWaktu(iso, sekarang) {
  if (!iso) return null
  const menit = Math.ceil((new Date(iso).getTime() - sekarang) / 60000)
  if (Number.isNaN(menit) || menit <= 0) return null
  if (menit < 2) return 'kurang dari 1 menit'
  const j = Math.floor(menit / 60)
  const m = menit % 60
  return j > 0 ? `${j} jam${m ? ` ${m} menit` : ''}` : `${m} menit`
}

function tanggalWaktu(iso) {
  if (!iso) return '—'
  try { return new Date(iso).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' }) } catch { return '—' }
}

/* ------------------------------------------------------------------ peta */

/** Menyamakan posisi/zoom dua peta (kiri & kanan). */
/** Tombol geser dua pilihan selebar penuh (gaya sama dengan halaman Validasi ArcGIS). */
function Segmen({ nilai, onPilih, pilihan, disabled, label }) {
  return (
    <div className="flex w-full rounded-lg bg-slate-100 p-0.5 text-xs font-medium" role="group" aria-label={label}>
      {pilihan.map(([k, l]) => (
        <button
          key={k} type="button" disabled={disabled} onClick={() => onPilih(k)}
          className={`flex-1 px-3 py-2 rounded-md transition-colors disabled:opacity-60 disabled:cursor-not-allowed ${nilai === k ? 'bg-white text-blue-700 shadow-sm font-semibold' : 'text-slate-500 hover:text-slate-700'}`}
        >
          {l}
        </button>
      ))}
    </div>
  )
}

/** Ukuran berkas ringkas (KB/MB/GB). */
function ukuranBerkas(b) {
  if (b >= 1073741824) return `${(b / 1073741824).toFixed(1).replace('.', ',')} GB`
  if (b >= 1048576) return `${(b / 1048576).toFixed(1).replace('.', ',')} MB`
  return `${Math.max(1, Math.round(b / 1024))} KB`
}

/** Kotak unggah: seluruh area bisa diklik atau berkas ditarik ke dalamnya (.zip shapefile / .gpkg). */
function KotakUnggah({ inputRef, file, onFile, disabled, judul }) {
  const [tarik, setTarik] = useState(false)
  const [salah, setSalah] = useState('')
  const terima = (f) => {
    if (!f) return
    if (!/\.(zip|gpkg)$/i.test(f.name)) { setSalah('Berkas harus berformat .zip (shapefile) atau .gpkg (GeoPackage).'); return }
    setSalah('')
    onFile(f)
  }
  return (
    <div className="space-y-1">
      <span className="text-xs font-medium text-slate-600">{judul}</span>
      <label
        className={`block border-2 border-dashed rounded-xl px-4 py-5 text-center cursor-pointer transition-colors ${tarik ? 'border-blue-500 bg-blue-50' : file ? 'border-blue-300 bg-blue-50/40 hover:border-blue-500' : 'border-slate-300 bg-slate-50 hover:border-blue-500 hover:bg-blue-50/30'} ${disabled ? 'opacity-60 pointer-events-none' : ''}`}
        onDragOver={(e) => { e.preventDefault(); setTarik(true) }}
        onDragLeave={() => setTarik(false)}
        onDrop={(e) => { e.preventDefault(); setTarik(false); if (!disabled) terima(e.dataTransfer.files?.[0]) }}
      >
        <input
          ref={inputRef} type="file" accept=".zip,.gpkg" className="hidden" disabled={disabled}
          onChange={(e) => { terima(e.target.files?.[0]); if (!e.target.files?.[0]) onFile(null) }}
        />
        {file ? (
          <div className="flex flex-col items-center gap-1">
            <FileCheck size={22} className="text-blue-600" />
            <p className="font-mono text-sm font-semibold text-slate-800 break-all">{file.name}</p>
            <p className="text-[11px] text-slate-400">{ukuranBerkas(file.size)} · klik atau tarik berkas lain untuk mengganti</p>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-1">
            <UploadCloud size={24} className="text-slate-400" />
            <p className="text-sm font-bold text-slate-900">Pilih atau tarik berkas</p>
            <p className="text-[13px] text-slate-500">.zip shapefile atau .gpkg</p>
          </div>
        )}
      </label>
      {salah && <p className="text-xs text-red-600">{salah}</p>}
    </div>
  )
}

function SinkronPeta({ id, refs }) {
  const map = useMap()
  useEffect(() => {
    refs.current[id] = map
    const lawan = id === 'lama' ? 'baru' : 'lama'
    const onMove = () => {
      const o = refs.current[lawan]
      if (!o || refs.current.kunci) return
      refs.current.kunci = true
      o.setView(map.getCenter(), map.getZoom(), { animate: false })
      refs.current.kunci = false
    }
    map.on('move', onMove)
    return () => { map.off('move', onMove); refs.current[id] = null }
  }, [map, id, refs])
  return null
}

function FitExtent({ extent }) {
  const map = useMap()
  useEffect(() => {
    if (!extent) return
    map.fitBounds([[extent.min_lat, extent.min_lng], [extent.max_lat, extent.max_lng]], { padding: [20, 20], animate: false })
  }, [extent, map])
  return null
}

function PetaSisi({ id, judul, sub, wms, cql, extent, refs }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
      <div className="px-3 py-2 border-b border-slate-100 flex items-center justify-between">
        <p className="text-sm font-semibold text-slate-800">{judul}</p>
        <p className="text-[11px] text-slate-500">{sub}</p>
      </div>
      <div className="h-[420px]">
        <MapContainer center={[-2.5, 118]} zoom={5} scrollWheelZoom className="h-full w-full">
          <TileLayer attribution="&copy; Esri" url="/tiles/esri/{z}/{x}/{y}" maxZoom={19} />
          {wms && (
            <WMSTileLayer
              key={`${id}-${cql}-${wms.sldKey}`}
              url={wms.url}
              layers={wms.layers}
              format="image/png"
              transparent
              version="1.1.0"
              {...(wms.sld ? { sld_body: wms.sld } : {})}
              {...(cql ? { cql_filter: cql } : {})}
            />
          )}
          <FitExtent extent={extent} />
          <SinkronPeta id={id} refs={refs} />
          <ScaleControl position="bottomleft" />
        </MapContainer>
      </div>
    </div>
  )
}

/**
 * Membuat dua pane Leaflet (data sebelum cleansing & data cleansing) lalu memotongnya di garis pembagi,
 * sehingga kedua layer tampil di SATU peta: kiri garis = data sebelum cleansing, kanan garis = data cleansing.
 * `posisi` = 0..1 (bagian lebar peta untuk sisi kiri).
 */
function PotongPane({ posisi, onSiap }) {
  const map = useMap()
  const posisiRef = useRef(posisi)

  const klip = useCallback(() => {
    const ukuran = map.getSize()
    const nw = map.containerPointToLayerPoint([0, 0])
    const se = map.containerPointToLayerPoint(ukuran)
    const x = nw.x + ukuran.x * posisiRef.current
    const kiri = map.getPane('paneLama')
    const kanan = map.getPane('paneBaru')
    if (kiri) kiri.style.clip = `rect(${nw.y}px,${x}px,${se.y}px,${nw.x}px)`
    if (kanan) kanan.style.clip = `rect(${nw.y}px,${se.x}px,${se.y}px,${x}px)`
  }, [map])

  useEffect(() => {
    if (!map.getPane('paneLama')) map.createPane('paneLama').style.zIndex = 210
    if (!map.getPane('paneBaru')) map.createPane('paneBaru').style.zIndex = 220
    map.on('move zoom resize', klip)
    klip()
    onSiap(true)
    return () => { map.off('move zoom resize', klip); onSiap(false) }
  }, [map, klip, onSiap])

  useEffect(() => { posisiRef.current = posisi; klip() }, [posisi, klip])
  return null
}

/** Satu peta dengan garis pembagi yang bisa digeser: data sebelum cleansing di kiri, data cleansing di kanan. */
function PetaSplit({ wmsLama, cqlLama, wmsBaru, cqlBaru, extent, subLama, subBaru }) {
  const [posisi, setPosisi] = useState(0.5)
  const [siap, setSiap] = useState(false)
  const wadah = useRef(null)
  const menggeser = useRef(false)

  const geser = (clientX) => {
    const r = wadah.current?.getBoundingClientRect()
    if (!r || !r.width) return
    setPosisi(Math.min(0.98, Math.max(0.02, (clientX - r.left) / r.width)))
  }

  const layer = (kunci, wms, cql, pane) => wms && (
    <WMSTileLayer
      key={`${kunci}-${cql}-${wms.sldKey}`}
      url={wms.url}
      layers={wms.layers}
      format="image/png"
      transparent
      version="1.1.0"
      pane={pane}
      {...(wms.sld ? { sld_body: wms.sld } : {})}
      {...(cql ? { cql_filter: cql } : {})}
    />
  )

  return (
    <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
      <div ref={wadah} className="relative isolate h-[520px]">
        <MapContainer center={[-2.5, 118]} zoom={5} scrollWheelZoom className="h-full w-full">
          <TileLayer attribution="&copy; Esri" url="/tiles/esri/{z}/{x}/{y}" maxZoom={19} />
          <PotongPane posisi={posisi} onSiap={setSiap} />
          {siap && layer('lama', wmsLama, cqlLama, 'paneLama')}
          {siap && layer('baru', wmsBaru, cqlBaru, 'paneBaru')}
          <FitExtent extent={extent} />
          <ScaleControl position="bottomleft" />
        </MapContainer>

        {/* label kedua sisi */}
        <div className="pointer-events-none absolute top-2 left-12 z-[1000] rounded-md bg-white/90 border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-700 shadow-sm">
          ◀ Sebelum cleansing <span className="font-normal text-slate-500">· {subLama}</span>
        </div>
        <div className="pointer-events-none absolute top-2 right-2 z-[1000] rounded-md bg-white/90 border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-700 shadow-sm">
          Sesudah cleansing <span className="font-normal text-slate-500">· {subBaru}</span> ▶
        </div>

        {/* garis pembagi + pegangan geser */}
        <div className="pointer-events-none absolute inset-y-0 z-[1000]" style={{ left: `${posisi * 100}%` }}>
          <div className="absolute inset-y-0 -translate-x-1/2 w-0.5 bg-blue-600 shadow" />
          <button
            type="button"
            role="slider"
            aria-label="Geser untuk membandingkan sebelum dan sesudah cleansing"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(posisi * 100)}
            title="Geser untuk membandingkan"
            onPointerDown={(e) => { e.preventDefault(); e.stopPropagation(); menggeser.current = true; e.currentTarget.setPointerCapture(e.pointerId) }}
            onPointerMove={(e) => { if (menggeser.current) geser(e.clientX) }}
            onPointerUp={(e) => { menggeser.current = false; e.currentTarget.releasePointerCapture?.(e.pointerId) }}
            onPointerCancel={() => { menggeser.current = false }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowLeft') setPosisi((v) => Math.max(0.02, v - 0.02))
              if (e.key === 'ArrowRight') setPosisi((v) => Math.min(0.98, v + 0.02))
            }}
            className="pointer-events-auto absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-blue-600 text-white text-sm font-bold shadow-lg border-2 border-white cursor-ew-resize touch-none focus:outline-none focus:ring-2 focus:ring-blue-300"
          >
            ◀▶
          </button>
        </div>
      </div>
      <p className="px-3 py-2 text-[11px] text-slate-500 border-t border-slate-100">
        Geser pegangan biru ke kiri/kanan (atau pakai tombol panah) untuk membandingkan. Kiri garis = sebelum cleansing, kanan garis = sesudah cleansing; zoom dan geser peta berlaku untuk keduanya.
      </p>
    </div>
  )
}

/* ------------------------------------------------------------------ UI kecil */

function Kartu({ label, nilai, cls = 'text-slate-900', sub }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2.5">
      <p className="text-[11px] text-slate-500">{label}</p>
      <p className={`text-xl font-bold ${cls}`}>{formatNumber(nilai)}</p>
      {sub && <p className="text-[10px] text-slate-400">{sub}</p>}
    </div>
  )
}

function ChipJenis({ daftar, warna }) {
  if (!daftar?.length) return <span className="text-slate-300">—</span>
  return (
    <div className="flex flex-wrap gap-1">
      {daftar.map((j) => (
        <span key={j.kode} className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 whitespace-nowrap"
          style={{ borderLeft: `3px solid ${warna[j.kode] || '#64748B'}` }}>{j.label}</span>
      ))}
    </div>
  )
}

/* ------------------------------------------------------------------ halaman */

export default function Perbandingan() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const bolehGantiMetode = user?.role === 'admin' || user?.type === 'validator' // halaman Validator hanya untuk validator/admin
  const [tampil, setTampil] = useState(null) // null = otomatis mengikuti status sesi | 'konfigurasi' | 'proses' | 'hasil'
  // --- langkah 1: project + file
  const [projects, setProjects] = useState([])
  const [loadingProject, setLoadingProject] = useState(true)
  const [sebelumSel, setSebelumSel] = useState('') // '' | id project (data SHP project) | 'unggah' (SHP unggahan)
  const [sesudahSel, setSesudahSel] = useState('') // id project (data hasil cleansing)
  const [file, setFile] = useState(null)
  const inputRef = useRef(null)
  // Sisi sesudah cleansing bila project belum punya data cleansing: sesudahSel === 'unggah' -> SHP diunggah sementara.
  const [fileSesudah, setFileSesudah] = useState(null)
  const inputSesudahRef = useRef(null)
  const [upload, setUpload] = useState({ state: 'idle', progress: 0, error: '' }) // idle|uploading
  const [menyiapkan, setMenyiapkan] = useState(false) // menyalin data SHP project sebagai data sebelum cleansing

  // --- sesi & hasil
  const [sesi, setSesi] = useState(null)
  const [ringkasan, setRingkasan] = useState(null)
  const [sudah, setSudah] = useState(false)
  const [membandingkan, setMembandingkan] = useState(false)
  const [errBanding, setErrBanding] = useState('')
  const [infoCocok, setInfoCocok] = useState(null)

  // --- peta
  const [peta, setPeta] = useState(null)
  const refsPeta = useRef({ lama: null, baru: null, kunci: false })
  const [idPeta, setIdPeta] = useState(null)
  const [modePeta, setModePeta] = useState('split') // 'split' = satu peta dengan garis pembagi (Geser), 'dua' = dua peta (Berdampingan)

  // --- daftar
  const [filter, setFilter] = useState({ jenis: '', kategori: '' })
  const [cariInput, setCariInput] = useState('')
  const [cari, setCari] = useState('')
  const [halaman, setHalaman] = useState(1)
  const [daftar, setDaftar] = useState({ data: [], meta: null })
  const [loadingDaftar, setLoadingDaftar] = useState(false)

  // --- riwayat perbandingan tersimpan
  const [riwayat, setRiwayat] = useState({ data: [], meta: { batas: 10, terpakai: 0 } })
  const [loadingRiwayat, setLoadingRiwayat] = useState(true)
  const [errRiwayat, setErrRiwayat] = useState('')
  const [membukaToken, setMembukaToken] = useState(null)

  const warna = useMemo(() => Object.fromEntries((peta?.jenis || []).map((j) => [j.kode, j.warna])), [peta])
  const tokenAktif = sesi?.token

  /** Samakan kedua dropdown dengan sesi yang dibuka (dari riwayat / setelah refresh). */
  const isiPilihan = (se) => {
    if (!se) return
    if (se.sumber_baru === 'unggahan') {
      setSesudahSel('unggah')
    } else {
      setSesudahSel(se.dataset_id ? String(se.dataset_id) : '')
    }
    setSebelumSel(se.sumber_lama === 'project' && se.dataset_sebelum_id ? String(se.dataset_sebelum_id) : 'unggah')
  }

  const resetSesi = useCallback(() => {
    simpanToken(null)
    setSesi(null); setRingkasan(null); setSudah(false); setPeta(null); setInfoCocok(null)
    setFilter({ jenis: '', kategori: '' }); setCari(''); setCariInput(''); setHalaman(1)
    setDaftar({ data: [], meta: null }); setIdPeta(null); setErrBanding(''); setTampil(null)
  }, [])

  const muatRiwayat = useCallback(async () => {
    try {
      const { data } = await http.get('/pembanding/riwayat', { timeout: 30000 })
      setRiwayat({ data: data.data || [], meta: data.meta || { batas: 10, terpakai: 0 } })
    } catch {
      setRiwayat((r) => r)
    } finally {
      setLoadingRiwayat(false)
    }
  }, [])

  useEffect(() => { muatRiwayat() }, [muatRiwayat])

  // Detak 30 detik: perbarui hitung mundur dan buang otomatis yang sudah kedaluwarsa (120 menit setelah unggah).
  const [sekarang, setSekarang] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setSekarang(Date.now()), 30000)
    return () => clearInterval(t)
  }, [])

  // Daftar project
  useEffect(() => {
    let batal = false
    http.get('/pembanding/project', { timeout: 30000 })
      .then(({ data }) => { if (!batal) setProjects(data.data || []) })
      .catch(() => { if (!batal) setProjects([]) })
      .finally(() => { if (!batal) setLoadingProject(false) })
    return () => { batal = true }
  }, [])

  // Data sudah kedaluwarsa & terhapus di server: tutup sesi yang sedang dibuka, segarkan riwayat.
  useEffect(() => {
    const habis = (iso) => iso && new Date(iso).getTime() <= sekarang
    if (sesi && habis(sesi.kedaluwarsa_pada)) {
      resetSesi()
      setErrRiwayat('Data perbandingan yang sedang dibuka sudah kedaluwarsa (2 jam setelah diunggah) dan terhapus otomatis. Mulai ulang perbandingan jika ingin membandingkan lagi.')
      muatRiwayat()
    } else if (riwayat.data.some((r) => habis(r.kedaluwarsa_pada))) {
      muatRiwayat()
    }
  }, [sekarang]) // eslint-disable-line react-hooks/exhaustive-deps

  // Saat halaman dibuka, selalu mulai dari Upload & Konfigurasi (tidak langsung menampilkan hasil lama).
  // Perbandingan sebelumnya tetap ada di "Riwayat perbandingan" dan dibuka lewat tombol "Buka".
  useEffect(() => { simpanToken(null) }, [])

  // Konfigurasi peta setelah dibandingkan
  useEffect(() => {
    if (!tokenAktif || !sudah) { setPeta(null); return }
    http.get(`/pembanding/${tokenAktif}/peta`, { timeout: 30000 })
      .then(({ data }) => setPeta(data))
      .catch(() => setPeta(null))
  }, [tokenAktif, sudah])

  // ID bidang untuk filter peta per kategori
  useEffect(() => {
    if (!tokenAktif || !sudah || !filter.kategori) { setIdPeta(null); return }
    let batal = false
    http.get(`/pembanding/${tokenAktif}/id-peta`, {
      params: { jenis: filter.jenis || undefined, kategori: filter.kategori }, timeout: 60000,
    })
      .then(({ data }) => { if (!batal) setIdPeta(data) })
      .catch(() => { if (!batal) setIdPeta(null) })
    return () => { batal = true }
  }, [tokenAktif, sudah, filter])

  // Daftar bidang
  useEffect(() => {
    if (!tokenAktif || !sudah) return
    let batal = false
    setLoadingDaftar(true)
    http.get(`/pembanding/${tokenAktif}/bidang`, {
      params: {
        jenis: filter.jenis || undefined, kategori: filter.kategori || undefined,
        cari: cari || undefined, page: halaman, per_page: 15,
      },
      timeout: 60000,
    })
      .then(({ data }) => { if (!batal) setDaftar(data) })
      .catch(() => { if (!batal) setDaftar({ data: [], meta: null }) })
      .finally(() => { if (!batal) setLoadingDaftar(false) })
    return () => { batal = true }
  }, [tokenAktif, sudah, filter, cari, halaman])

  // Debounce pencarian NIB
  useEffect(() => {
    const t = setTimeout(() => { setCari(cariInput.trim()); setHalaman(1) }, 400)
    return () => clearTimeout(t)
  }, [cariInput])

  /* ---- aksi ---- */
  /** Data sebelum cleansing = SHP project terpilih yang sudah ada di sistem (tanpa unggah). */
  const mulaiDariProject = async () => {
    if (!sebelumSel || sebelumSel === 'unggah' || !sesudahSel) return
    if (sesudahUnggah && !fileSesudah) return
    setMenyiapkan(true); setUpload({ state: 'idle', progress: 0, error: '' })
    try {
      resetSesi()
      let payload = { dataset_sebelum_id: Number(sebelumSel), dataset_sesudah_id: Number(sesudahSel) }
      let opsi = { timeout: TIMEOUT_PANJANG }
      if (sesudahUnggah) {
        payload = new FormData()
        payload.append('dataset_sebelum_id', sebelumSel)
        payload.append('file_sesudah', fileSesudah)
        opsi = { ...opsi, headers: { 'Content-Type': 'multipart/form-data' }, maxContentLength: Infinity, maxBodyLength: Infinity }
      }
      const { data } = await http.post('/pembanding/dari-project', payload, opsi)
      simpanToken(data.sesi.token)
      const detail = await http.get(`/pembanding/${data.sesi.token}`, { timeout: 30000 })
      setSesi(detail.data.sesi)
      muatRiwayat()
    } catch (e) {
      setUpload({ state: 'idle', progress: 0, error: pesanError(e, 'Gagal menyiapkan data sebelum cleansing dari project.') })
    } finally {
      setMenyiapkan(false)
    }
  }

  const mulaiUnggah = async () => {
    if (sebelumSel !== 'unggah' || !sesudahSel || !file) return
    if (sesudahUnggah && !fileSesudah) return
    setUpload({ state: 'uploading', progress: 0, error: '' })
    try {
      resetSesi() // sesi sebelumnya tetap di riwayat sampai kedaluwarsa (2 jam setelah unggah) atau dihapus manual
      const form = new FormData()
      if (!sesudahUnggah) form.append('dataset_id', sesudahSel) // dataset_id = project data SESUDAH cleansing
      form.append('file', file)
      if (sesudahUnggah) form.append('file_sesudah', fileSesudah)
      const { data } = await http.post('/pembanding/upload', form, {
        headers: { 'Content-Type': 'multipart/form-data' },
        timeout: TIMEOUT_PANJANG, maxContentLength: Infinity, maxBodyLength: Infinity,
        onUploadProgress: (e) => { if (e.total) setUpload((u) => ({ ...u, progress: Math.round((e.loaded / e.total) * 100) })) },
      })
      simpanToken(data.sesi.token)
      const detail = await http.get(`/pembanding/${data.sesi.token}`, { timeout: 30000 })
      setSesi(detail.data.sesi)
      setUpload({ state: 'idle', progress: 0, error: '' })
      muatRiwayat()
    } catch (e) {
      setUpload({ state: 'idle', progress: 0, error: pesanError(e, 'Gagal mengunggah/memproses SHP data sebelum cleansing.') })
    }
  }

  const bandingkan = async () => {
    if (!tokenAktif) return
    setMembandingkan(true); setErrBanding('')
    try {
      // Tanpa parameter: backend memakai ambang bawaan (geometri 0,5; ubah 0,95).
      const { data } = await http.post(`/pembanding/${tokenAktif}/bandingkan`, {}, { timeout: TIMEOUT_PANJANG })
      setRingkasan(data.ringkasan); setInfoCocok(data.pencocokan); setSudah(true)
      setFilter({ jenis: '', kategori: '' }); setHalaman(1); setTampil('proses')
      muatRiwayat()
    } catch (e) {
      const status = e?.response?.status
      setErrBanding(pesanError(e, 'Gagal membandingkan.'))
      if (status === 404 || status === 410) { resetSesi(); muatRiwayat() }
    } finally {
      setMembandingkan(false)
    }
  }

  const bersihkan = async () => {
    if (!tokenAktif) return
    if (!window.confirm('Hapus data sebelum cleansing sementara ini beserta hasil perbandingannya sekarang? (Data ini juga akan terhapus otomatis 2 jam setelah dibuat.) Setelah dihapus Anda harus memulai ulang jika ingin membandingkan lagi. Data project dan data cleansing tidak ikut terhapus.')) return
    try { await http.delete(`/pembanding/${tokenAktif}`) } catch (e) { setErrBanding(pesanError(e, 'Gagal menghapus.')); return }
    resetSesi(); setFile(null); setFileSesudah(null)
    if (inputRef.current) inputRef.current.value = ''
    if (inputSesudahRef.current) inputSesudahRef.current.value = ''
    muatRiwayat()
  }

  /** Buka kembali perbandingan tersimpan dari daftar riwayat (tanpa unggah ulang). */
  const bukaSesi = async (token) => {
    if (token === tokenAktif) { window.scrollTo({ top: 0, behavior: 'smooth' }); return }
    setMembukaToken(token); setErrRiwayat('')
    try {
      const { data } = await http.get(`/pembanding/${token}`, { timeout: 30000 })
      resetSesi()
      simpanToken(token)
      setSesi(data.sesi); setSudah(data.sudah_dibandingkan); setRingkasan(data.ringkasan)
      isiPilihan(data.sesi)
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } catch (e) {
      setErrRiwayat(pesanError(e, 'Gagal membuka perbandingan.'))
      muatRiwayat()
    } finally {
      setMembukaToken(null)
    }
  }

  const hapusRiwayat = async (r) => {
    if (!window.confirm(`Hapus "${r.nama_file || 'data sebelum cleansing'}" dari riwayat? Setelah dihapus Anda harus memulai ulang jika ingin membandingkan lagi. Data project dan data cleansing tidak ikut terhapus.`)) return
    setErrRiwayat('')
    try {
      await http.delete(`/pembanding/${r.token}`)
    } catch (e) {
      if (e?.response?.status !== 404) { setErrRiwayat(pesanError(e, 'Gagal menghapus.')); return }
    }
    if (r.token === tokenAktif) { resetSesi(); setFile(null); setFileSesudah(null); if (inputRef.current) inputRef.current.value = ''; if (inputSesudahRef.current) inputSesudahRef.current.value = '' }
    muatRiwayat()
  }

  const pilihFilter = (jenis, kategori) => {
    setFilter({ jenis: jenis || '', kategori: kategori || '' }); setHalaman(1)
  }

  /* ---- CQL peta ---- */
  const jenisAktif = peta?.jenis?.find((j) => j.kode === filter.jenis)
  const cqlSisi = (sisi) => {
    if (!peta) return ''
    const dasar = peta.geoserver[sisi].cql_dasar
    if (filter.kategori && idPeta && !idPeta.terpotong) {
      const kondisi = sisi === 'lama'
        ? (idPeta.lid.length ? `row_id IN (${idPeta.lid.join(',')})` : '1=0')
        : (idPeta.bid.length ? `id IN (${idPeta.bid.map((v) => `'${escCql(v)}'`).join(',')})` : '1=0')
      return `${dasar} AND ${kondisi}`
    }
    if (jenisAktif) return `${dasar} AND ${jenisAktif.kolom}=true`
    return dasar
  }
  // Warna bidang = warna peta utama (SLD dari backend): merah/hijau bila semua jenis, warna jenis bila satu jenis dipilih.
  const wms = (sisi) => {
    if (!peta) return null
    const g = peta.geoserver[sisi]
    const sld = (filter.jenis && g.sld_jenis?.[filter.jenis]) || g.sld_default || ''
    return {
      url: `${peta.geoserver.base_url}/${peta.geoserver.workspace}/wms`,
      layers: `${peta.geoserver.workspace}:${g.layer}`,
      sld,
      sldKey: filter.jenis || 'semua',
    }
  }

  const projectSebelum = projects.find((p) => String(p.id) === String(sebelumSel))
  const sesudahUnggah = sesudahSel === 'unggah'
  const projectSesudah = sesudahUnggah ? null : projects.find((p) => String(p.id) === String(sesudahSel))
  const daftarSebelum = projects.filter((p) => p.ada_sebelum)
  const daftarSesudah = projects.filter((p) => p.ada_cleansing)
  const sibuk = upload.state === 'uploading' || menyiapkan
  const pilihSesudah = (v) => {
    setSesudahSel(v)
    if (v !== 'unggah') { setFileSesudah(null); if (inputSesudahRef.current) inputSesudahRef.current.value = '' }
    if (v === 'unggah') return
    // Kemudahan: bila data sebelum cleansing belum dipilih, pakai project yang sama (atau unggah bila project itu belum punya).
    if (v && !sebelumSel) {
      const p = projects.find((x) => String(x.id) === String(v))
      setSebelumSel(p?.ada_sebelum ? String(p.id) : 'unggah')
    }
  }
  const sebelumUnggah = sebelumSel === 'unggah'
  const pilihModeSebelum = (m) => {
    if (m === 'unggah') { setSebelumSel('unggah'); return }
    setSebelumSel('')
    setFile(null); if (inputRef.current) inputRef.current.value = ''
  }
  const pilihModeSesudah = (m) => {
    if (m === 'unggah') { pilihSesudah('unggah'); return }
    setSesudahSel('')
    setFileSesudah(null); if (inputSesudahRef.current) inputSesudahRef.current.value = ''
  }
  const u = ringkasan?.umum
  const langkahAuto = sudah ? 'hasil' : sesi ? 'proses' : 'konfigurasi'
  const langkahPilih = tampil || langkahAuto
  const langkah = langkahPilih !== 'konfigurasi' && !sesi ? 'konfigurasi' : (langkahPilih === 'hasil' && !sudah ? 'proses' : langkahPilih)
  const aktifLangkah = (langkah === 'konfigurasi' ? 2 : langkah === 'proses' ? 3 : 4) - (bolehGantiMetode ? 0 : 1)
  const jenisOverlap = ringkasan?.per_jenis?.find((j) => j.kode === 'overlap_gap')
  const selisihAnomali = u ? u.anomali_baru - u.anomali_lama : 0
  const namaSebelum = sesi?.nama_file || sesi?.project_sebelum?.nama || 'data sebelum cleansing'
  const namaSesudah = sesi?.sumber_baru === 'unggahan' ? 'Data sesudah cleansing (unggahan)' : (sesi?.project?.nama || projectSesudah?.nama || '-')
  const lamaKedaluwarsa = sesi?.kedaluwarsa_pada ? sisaWaktu(sesi.kedaluwarsa_pada, sekarang) : null

  return (
    <main className="p-4 sm:p-6 space-y-4">
      <div>
        <p className="text-xs font-semibold text-blue-600 uppercase tracking-wide">Analisis perbandingan cleansing</p>
        <h1 className="font-bold text-slate-800 text-2xl mt-0.5">{JUDUL_LANGKAH[langkah]}</h1>
      </div>

      <IndikatorLangkah langkahAktif={aktifLangkah} daftar={bolehGantiMetode ? LANGKAH : LANGKAH_MANDIRI} />

      {/* ------------------------------------------------------------ Upload & Konfigurasi */}
      {langkah === 'konfigurasi' && (
        <>
          <div className="flex items-center justify-between gap-3">
            <span className="text-[13px] text-slate-500">Analisis perbandingan cleansing · data sebelum cleansing (1) dibandingkan dengan data sesudah cleansing (2)</span>
            {bolehGantiMetode && (
              <button onClick={() => navigate('/admin/validator')} className="text-sm font-medium text-blue-600 hover:text-blue-700 hover:underline">
                Ganti metode validasi
              </button>
            )}
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Slot no={1} judul="Data anomali sebelum cleansing" sub="Data dasar (base)" isi={sebelumUnggah ? Boolean(file) : Boolean(sebelumSel)} pakai="Perbandingan cleansing">
              <Segmen
                nilai={sebelumUnggah ? 'unggah' : 'project'} onPilih={pilihModeSebelum} disabled={sibuk}
                label="Asal data sebelum cleansing"
                pilihan={[['project', 'Project di sistem'], ['unggah', 'Unggah berkas']]}
              />

              {!sebelumUnggah && (
                <div className="block">
                  <span className="text-xs font-medium text-slate-600">Project{daftarSebelum.length > 0 && <span className="text-slate-400 font-normal"> · {formatNumber(daftarSebelum.length)} tersedia</span>}</span>
                  <PilihanCari
                    value={sebelumSel} onChange={setSebelumSel}
                    disabled={loadingProject || sibuk || daftarSebelum.length === 0}
                    className="mt-1 w-full h-10 text-sm"
                    placeholder={loadingProject ? 'Memuat project…' : daftarSebelum.length === 0 ? 'Belum ada project dengan data sebelum cleansing' : 'Pilih data sebelum cleansing…'}
                    options={daftarSebelum.map((p) => ({ value: String(p.id), label: `${p.nama} — ${formatNumber(p.total_sebelum ?? p.total_bidang)} bidang` }))}
                  />
                  {daftarSebelum.length === 0 && !loadingProject && (
                    <p className="mt-1 text-[11px] text-slate-500">Belum ada project dengan data sebelum cleansing. Gunakan &quot;Unggah berkas&quot;.</p>
                  )}
                </div>
              )}

              {sebelumUnggah && (
                <div className="space-y-2">
                  <KotakUnggah inputRef={inputRef} file={file} onFile={setFile} disabled={sibuk} judul="Shapefile (.zip) atau GeoPackage (.gpkg) data sebelum cleansing" />
                  <p className="text-[11px] text-slate-500">Bidang tanah (Polygon). Disimpan sementara selama 2 jam untuk perbandingan, lalu terhapus otomatis.</p>
                  {upload.state === 'uploading' && (
                    <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
                      <div className="h-full bg-blue-600 transition-all" style={{ width: `${upload.progress}%` }} />
                    </div>
                  )}
                </div>
              )}
              {projectSebelum && !sebelumUnggah && (
                <p className="text-xs text-slate-500">{formatNumber(projectSebelum.total_sebelum ?? projectSebelum.total_bidang)} bidang sebelum cleansing</p>
              )}
            </Slot>

            <Slot no={2} judul="Data anomali sesudah cleansing" sub="Hasil cleansing (impor Data Cleansing) atau unggah SHP" isi={sesudahUnggah ? Boolean(fileSesudah) : Boolean(sesudahSel)} pakai="Perbandingan cleansing">
              <Segmen
                nilai={sesudahUnggah ? 'unggah' : 'project'} onPilih={pilihModeSesudah} disabled={sibuk}
                label="Asal data sesudah cleansing"
                pilihan={[['project', 'Project di sistem'], ['unggah', 'Unggah berkas']]}
              />

              {!sesudahUnggah && (
                <div className="block">
                  <span className="text-xs font-medium text-slate-600">Project{daftarSesudah.length > 0 && <span className="text-slate-400 font-normal"> · {formatNumber(daftarSesudah.length)} tersedia</span>}</span>
                  <PilihanCari
                    value={sesudahSel} onChange={pilihSesudah}
                    disabled={loadingProject || sibuk || daftarSesudah.length === 0}
                    className="mt-1 w-full h-10 text-sm"
                    placeholder={loadingProject ? 'Memuat project…' : daftarSesudah.length === 0 ? 'Belum ada project dengan data cleansing' : 'Pilih data sesudah cleansing…'}
                    options={daftarSesudah.map((p) => ({ value: String(p.id), label: `${p.nama} — ${formatNumber(p.total_cleansing)} bidang` }))}
                  />
                  {daftarSesudah.length === 0 && !loadingProject && (
                    <p className="mt-1 text-[11px] text-slate-500">Belum ada project dengan data cleansing. Gunakan &quot;Unggah berkas&quot;, atau impor lewat menu Impor Data dengan tujuan &quot;Data Cleansing&quot;.</p>
                  )}
                </div>
              )}

              {sesudahUnggah && (
                <div className="space-y-2">
                  <KotakUnggah inputRef={inputSesudahRef} file={fileSesudah} onFile={setFileSesudah} disabled={sibuk} judul="Shapefile (.zip) atau GeoPackage (.gpkg) data sesudah cleansing" />
                  <p className="text-[11px] text-slate-500">Bidang tanah (Polygon). Disimpan sementara selama 2 jam untuk perbandingan, lalu terhapus otomatis. Data cleansing project tidak diubah.</p>
                  {upload.state === 'uploading' && (
                    <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
                      <div className="h-full bg-blue-600 transition-all" style={{ width: `${upload.progress}%` }} />
                    </div>
                  )}
                </div>
              )}
              {projectSesudah && !sesudahUnggah && (
                <p className="text-xs text-slate-500">{formatNumber(projectSesudah.total_cleansing)} bidang sesudah cleansing</p>
              )}
            </Slot>
          </div>

          {upload.error && (
            <p className="flex items-start gap-2 text-sm text-red-700"><AlertTriangle size={16} className="shrink-0 mt-0.5" />{upload.error}</p>
          )}

          <div className="flex items-center justify-between gap-3">
            {bolehGantiMetode ? (
              <button onClick={() => navigate('/admin/validator')} className="flex items-center gap-1 text-sm font-medium border border-slate-300 bg-white rounded-lg px-4 py-2.5 text-slate-800 hover:bg-slate-50">
                <ChevronLeft size={15} /> Kembali
              </button>
            ) : <span />}
            <div className="flex items-center gap-3">
              {sesi && (
                <button onClick={() => setTampil(null)} className="flex items-center gap-1 text-sm font-medium text-blue-600 hover:text-blue-700 hover:underline">
                  Lanjut ke {sudah ? 'Hasil' : 'Proses'} <ChevronRight size={15} />
                </button>
              )}
              <button
                onClick={sebelumSel === 'unggah' ? mulaiUnggah : mulaiDariProject}
                disabled={sibuk || !sesudahSel || !sebelumSel || (sebelumSel === 'unggah' && !file) || (sesudahUnggah && !fileSesudah)}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 disabled:opacity-45 disabled:cursor-not-allowed"
              >
                {sibuk ? <Loader2 size={16} className="animate-spin" /> : (sebelumSel === 'unggah' || sesudahUnggah) ? <UploadCloud size={16} /> : <GitCompareArrows size={16} />}
                {upload.state === 'uploading'
                  ? (upload.progress < 100 ? `Mengunggah ${upload.progress}%` : 'Memproses…')
                  : menyiapkan ? 'Menyiapkan data…'
                    : (sebelumSel === 'unggah' || sesudahUnggah) ? 'Unggah & siapkan' : 'Siapkan perbandingan'}
              </button>
            </div>
          </div>

          {/* 6. Riwayat perbandingan tersimpan */}
          <section className="card">
            <header className="flex flex-wrap items-center gap-3 px-4 py-3 border-b border-slate-100">
              <History size={16} className="text-slate-500" />
              <h2 className="font-semibold text-slate-800 text-sm mr-auto">Riwayat perbandingan (data sebelum cleansing sementara, 2 jam)</h2>
              <span className="text-xs text-slate-500">{riwayat.meta.terpakai} / {riwayat.meta.batas} aktif milik Anda</span>
            </header>

            {errRiwayat && (
              <p className="px-4 pt-3 flex items-start gap-2 text-sm text-red-700"><AlertTriangle size={16} className="shrink-0 mt-0.5" />{errRiwayat}</p>
            )}

            <div className="overflow-x-auto">
              <table className="min-w-full text-sm">
                <thead className="bg-slate-50 text-slate-600 text-xs">
                  <tr>
                    <th className="text-left font-semibold px-3 py-2">Sumber data sebelum cleansing</th>
                    <th className="text-left font-semibold px-3 py-2">Data sesudah cleansing (project / unggahan)</th>
                    <th className="text-right font-semibold px-3 py-2">Data sebelum cleansing</th>
                    <th className="text-left font-semibold px-3 py-2">Diunggah / terhapus otomatis</th>
                    <th className="text-left font-semibold px-3 py-2">Hasil perbandingan</th>
                    <th className="text-right font-semibold px-3 py-2">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loadingRiwayat && (
                    <tr><td colSpan={6} className="px-3 py-8 text-center text-slate-400"><Loader2 size={16} className="inline animate-spin mr-2" />Memuat…</td></tr>
                  )}
                  {!loadingRiwayat && riwayat.data.length === 0 && (
                    <tr><td colSpan={6} className="px-3 py-8 text-center text-slate-400">Belum ada perbandingan. Pilih data di atas; hasilnya muncul di sini dan terhapus otomatis 2 jam kemudian.</td></tr>
                  )}
                  {!loadingRiwayat && riwayat.data.map((r) => {
                    const aktif = r.token === tokenAktif
                    return (
                      <tr key={r.token} className={aktif ? 'bg-blue-50/60' : 'hover:bg-slate-50'}>
                        <td className="px-3 py-2">
                          <span className="inline-flex items-center gap-2 text-slate-800">
                            <FileArchive size={14} className="text-slate-400 shrink-0" />{r.nama_file || 'SHP data sebelum cleansing'}
                          </span>
                          <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">{r.sumber_lama === 'project' ? `SHP project${r.project_sebelum ? ` ${r.project_sebelum.nama}` : ''}` : 'SHP unggahan'}</span>
                          {aktif && <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-blue-600 text-white">sedang dibuka</span>}
                          {r.pengunggah && !r.milik_sendiri && <p className="text-[11px] text-slate-400">oleh {r.pengunggah}</p>}
                        </td>
                        <td className="px-3 py-2 text-slate-700">
                          {r.sumber_baru === 'unggahan' && <span className="mr-2 text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">SHP unggahan</span>}
                          {r.project?.nama || (r.sumber_baru === 'unggahan' ? null : <span className="text-amber-700">Project sudah dihapus</span>)}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums text-slate-600">
                          {formatNumber(r.jumlah_fitur)} bidang<span className="text-slate-400"> · {formatNumber(r.jumlah_anomali)} anomali</span>
                        </td>
                        <td className="px-3 py-2 text-slate-600 whitespace-nowrap">
                          {tanggalWaktu(r.diunggah_pada)}
                          {r.kedaluwarsa_pada && (
                            <p className={`text-[11px] ${new Date(r.kedaluwarsa_pada).getTime() - sekarang <= 15 * 60000 ? 'text-red-600' : 'text-slate-400'}`}>
                              terhapus {sisaWaktu(r.kedaluwarsa_pada, sekarang) ? `${sisaWaktu(r.kedaluwarsa_pada, sekarang)} lagi` : 'segera'}
                            </p>
                          )}
                        </td>
                        <td className="px-3 py-2 text-slate-600">
                          {r.sudah_dibandingkan
                            ? <>Anomali {formatNumber(r.anomali_lama)} → {formatNumber(r.anomali_baru)}</>
                            : <span className="text-slate-400">Belum dibandingkan</span>}
                        </td>
                        <td className="px-3 py-2">
                          <div className="flex justify-end gap-2">
                            <button onClick={() => bukaSesi(r.token)} disabled={membukaToken === r.token}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-blue-200 text-blue-700 text-xs font-medium hover:bg-blue-50 disabled:opacity-60">
                              {membukaToken === r.token ? <Loader2 size={13} className="animate-spin" /> : <FolderOpen size={13} />}
                              {aktif ? 'Ke atas' : 'Buka'}
                            </button>
                            {r.bisa_hapus && (
                              <button onClick={() => hapusRiwayat(r)} title="Hapus dari riwayat"
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-200 text-red-700 text-xs font-medium hover:bg-red-50">
                                <Trash2 size={13} /> Hapus
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      {/* ------------------------------------------------------------ Proses */}
      {langkah === 'proses' && sesi && (
        <>
          <div className="card p-5 space-y-3">
            <h2 className="font-semibold text-slate-900 text-base">Ringkasan pemrosesan</h2>
            <ul className="space-y-1.5 text-xs text-slate-700">
              <li className="flex gap-2"><CheckCircle2 size={14} className="text-emerald-600 shrink-0 mt-0.5" />
                <span>Data sebelum cleansing (1): <span className="font-mono">{namaSebelum}</span> ({sesi.sumber_lama === 'project' ? 'dari SHP project' : 'SHP unggahan'}) · {formatNumber(sesi.jumlah_fitur)} bidang{sesi.jumlah_anomali != null && <> · {formatNumber(sesi.jumlah_anomali)} anomali</>}</span>
              </li>
              <li className="flex gap-2"><CheckCircle2 size={14} className="text-emerald-600 shrink-0 mt-0.5" />
                <span>Data sesudah cleansing (2): {sesi.sumber_baru === 'unggahan' ? <>SHP/GeoPackage unggahan</> : <>project <b>{namaSesudah}</b></>}{sesi.jumlah_cleansing != null && <> · {formatNumber(sesi.jumlah_cleansing)} bidang</>}</span>
              </li>
              <li className="flex gap-2"><CheckCircle2 size={14} className="text-emerald-600 shrink-0 mt-0.5" />
                <span>Kunci pencocokan: NIB lebih dulu, lalu letak/bentuk bidang bila NIB berubah. Ambang pencocokan memakai nilai bawaan sistem.</span>
              </li>
              <li className="flex gap-2"><CheckCircle2 size={14} className="text-emerald-600 shrink-0 mt-0.5" />
                <span>Data project dan data cleansing tidak diubah oleh perbandingan ini.</span>
              </li>
              {sesi.kedaluwarsa_pada && (
                <li className="flex gap-2">
                  <AlertTriangle size={14} className="text-amber-500 shrink-0 mt-0.5" />
                  <span>Data sebelum cleansing sementara terhapus otomatis {tanggalWaktu(sesi.kedaluwarsa_pada)} ({lamaKedaluwarsa ? `${lamaKedaluwarsa} lagi` : 'segera'}).</span>
                </li>
              )}
              {sudah && (
                <li className="flex gap-2"><CheckCircle2 size={14} className="text-emerald-600 shrink-0 mt-0.5" /><span>Perbandingan selesai. Hasil siap dilihat.</span></li>
              )}
            </ul>
            {errBanding && <p className="flex items-start gap-2 text-sm text-red-700"><AlertTriangle size={16} className="shrink-0 mt-0.5" />{errBanding}</p>}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button onClick={() => setTampil('konfigurasi')} disabled={membandingkan} className="flex items-center gap-1 text-sm font-medium border border-slate-300 bg-white rounded-lg px-4 py-2.5 text-slate-800 hover:bg-slate-50 disabled:opacity-50">
                <ChevronLeft size={15} /> Kembali
              </button>
              <button onClick={bersihkan} disabled={membandingkan}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-red-200 bg-white text-red-700 text-sm font-medium hover:bg-red-50 disabled:opacity-60">
                <Trash2 size={15} /> Hapus dari riwayat
              </button>
            </div>
            <div className="flex items-center gap-2">
              <button onClick={bandingkan} disabled={membandingkan}
                className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-semibold disabled:opacity-60 ${sudah ? 'border border-slate-300 bg-white text-slate-800 hover:bg-slate-50' : 'bg-blue-600 text-white hover:bg-blue-700'}`}>
                {membandingkan ? <Loader2 size={16} className="animate-spin" /> : <GitCompareArrows size={16} />}
                {membandingkan ? 'Membandingkan…' : sudah ? 'Bandingkan ulang' : 'Bandingkan Sekarang'}
              </button>
              {sudah && (
                <button onClick={() => setTampil('hasil')} className="flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-lg px-5 py-2.5">
                  Lihat Hasil <ChevronRight size={15} />
                </button>
              )}
            </div>
          </div>
        </>
      )}

      {/* ------------------------------------------------------------ Hasil */}
      {langkah === 'hasil' && sudah && u && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-slate-500">
              (1) <span className="font-mono">{namaSebelum}</span> → (2) <span className="font-mono">{namaSesudah}</span>
            </p>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="card p-4">
              <p className="text-[13px] text-slate-500">Jumlah bidang</p>
              <p className="text-2xl font-bold text-slate-900 mt-1">{formatNumber(u.total_lama)} → {formatNumber(u.total_baru)}</p>
              <p className="text-[13px] text-slate-500 mt-0.5">
                {formatNumber(u.hilang)} tidak ada di sesudah cleansing
                <InfoTip kanan teks="Bidang yang tidak ditemukan pada data sesudah cleansing, misalnya tertutup tetangga saat overlap dipotong. Datanya tetap tercatat di data sebelum cleansing." />
              </p>
            </div>
            <div className="card p-4">
              <p className="text-[13px] text-slate-500">Bidang beranomali</p>
              <p className="text-2xl font-bold text-slate-900 mt-1">{formatNumber(u.anomali_lama)} → {formatNumber(u.anomali_baru)}</p>
              <p className="text-[13px] text-slate-500 mt-0.5">
                {selisihAnomali < 0 ? `berkurang ${formatNumber(-selisihAnomali)}` : selisihAnomali > 0 ? `bertambah ${formatNumber(selisihAnomali)}` : 'tidak berubah'}
              </p>
            </div>
            <div className="card p-4">
              <p className="text-[13px] text-slate-500">Overlap-gap</p>
              <p className="text-2xl font-bold text-slate-900 mt-1">
                {jenisOverlap ? `${formatNumber(jenisOverlap.lama_total)} → ${formatNumber(jenisOverlap.baru_total)}` : '—'}
              </p>
              <p className="text-[13px] text-slate-500 mt-0.5">{jenisOverlap ? 'sebelum → sesudah cleansing' : 'jenis tidak ada di hasil'}</p>
            </div>
            <div className="card p-4">
              <p className="text-[13px] text-slate-500">Bentuk berubah</p>
              <p className="text-2xl font-bold text-slate-900 mt-1">{formatNumber(u.berubah)}</p>
              <p className="text-[13px] text-slate-500 mt-0.5">bidang yang ada di kedua data</p>
            </div>
          </div>

          <div className="card p-5 space-y-3">
            <h2 className="font-semibold text-slate-900 text-base">
              Perbandingan bidang
              <InfoTip teks="Seluruh bidang, tidak terbatas pada bidang beranomali. Klik status di daftar bidang untuk menyaring." />
            </h2>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <Kartu label="Tidak berubah" nilai={u.tetap} cls="text-emerald-700" sub="terdapat pada kedua data dengan bentuk yang sama" />
              <Kartu label="Bentuk berubah" nilai={u.berubah} cls="text-amber-700" sub="terdapat pada kedua data dengan bentuk yang berbeda" />
              <Kartu label="Tidak ada di sesudah cleansing" nilai={u.hilang} cls="text-slate-600" sub="tidak ditemukan pada data sesudah cleansing" />
              <Kartu label="Hanya di sesudah cleansing" nilai={u.baru} cls="text-blue-700" sub="tidak ditemukan pada data sebelum cleansing" />
            </div>
            <p className="text-[11px] text-slate-500">
              Pencocokan bidang: {formatNumber(u.via_nib)} berdasarkan NIB dan {formatNumber(u.via_geometri)} berdasarkan letak/bentuk bidang.
            </p>
          </div>

          <div className="card p-5 space-y-3">
            <h2 className="font-semibold text-slate-900 text-base">Perbandingan anomali per jenis</h2>
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="min-w-full text-sm">
                <thead className="bg-slate-50 text-slate-500 text-xs">
                  <tr>
                    <th rowSpan={2} className="text-left font-semibold px-3 py-2 align-bottom">Jenis anomali</th>
                    <th colSpan={4} className="text-center font-semibold px-3 py-1.5 border-l border-slate-200 bg-slate-100">SEBELUM CLEANSING</th>
                    <th colSpan={3} className="text-center font-semibold px-3 py-1.5 border-l border-slate-200 bg-blue-50">SESUDAH CLEANSING</th>
                  </tr>
                  <tr>
                    {KOLOM_KATEGORI.map((k) => (
                      <th key={k.key} title={k.tip} className={`text-right font-semibold px-3 py-2 whitespace-nowrap ${k.key === 'lama_total' || k.key === 'baru_muncul' ? 'border-l border-slate-200' : ''}`}>{k.label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {ringkasan.per_jenis.map((j) => (
                    <tr key={j.kode} className={filter.jenis === j.kode ? 'bg-blue-50/60' : ''}>
                      <td className="px-3 py-2">
                        <button onClick={() => pilihFilter(j.kode, '')} className="flex items-center gap-2 text-left font-semibold text-slate-900 hover:underline">
                          <span className="w-2.5 h-2.5 rounded-sm" style={{ background: j.warna }} />{j.label}
                        </button>
                      </td>
                      {KOLOM_KATEGORI.map((k) => (
                        <td key={k.key} className={`px-3 py-2 text-right tabular-nums ${k.key === 'lama_total' || k.key === 'baru_muncul' ? 'border-l border-slate-100' : ''}`}>
                          {k.kategori && j[k.key] > 0 ? (
                            <button onClick={() => pilihFilter(j.kode, k.kategori)}
                              className={`hover:underline ${k.warna || ''} ${filter.jenis === j.kode && filter.kategori === k.kategori ? 'font-bold underline' : ''}`}>
                              {formatNumber(j[k.key])}
                            </button>
                          ) : (
                            <span className={k.tebal ? 'font-semibold text-slate-800' : 'text-slate-400'}>{formatNumber(j[k.key])}</span>
                          )}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-[11px] text-slate-500">
              Klik angka (atau nama jenis) untuk menampilkan bidang terkait pada peta dan daftar di bawah. Satu bidang dapat memiliki lebih dari satu jenis anomali,
              sehingga jumlah seluruh baris dapat berbeda dari jumlah total anomali.
            </p>
          </div>

          {/* Peta */}
          {peta && (
            <div className="card p-5 space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-semibold text-slate-900 text-base mr-auto">Peta sebelum dan sesudah cleansing</h2>
                <div className="inline-flex rounded-lg border border-slate-300 overflow-hidden text-xs font-medium" role="group" aria-label="Mode tampilan peta">
                  {[['split', 'Geser'], ['dua', 'Berdampingan']].map(([k, label]) => (
                    <button key={k} type="button" onClick={() => setModePeta(k)}
                      className={`px-3 py-1.5 ${modePeta === k ? 'bg-blue-600 text-white' : 'bg-white text-slate-600 hover:bg-slate-50'}`}>
                      {label}
                    </button>
                  ))}
                </div>
                {(filter.jenis || filter.kategori) && (
                  <span className="inline-flex items-center gap-1 text-xs rounded-full bg-blue-100 text-blue-800 px-2.5 py-1">
                    {jenisAktif?.label || 'Semua jenis'}{filter.kategori && ` · ${filter.kategori.replace(/_/g, ' ')}`}
                    <button onClick={() => pilihFilter('', '')} title="Hapus filter"><X size={12} /></button>
                  </span>
                )}
                {idPeta?.terpotong && (
                  <span className="text-[11px] text-amber-700">Hasil terlalu banyak untuk disaring per kategori di peta; peta hanya disaring per jenis.</span>
                )}
              </div>
              {modePeta === 'split' ? (
                <PetaSplit
                  wmsLama={wms('lama')} cqlLama={cqlSisi('lama')}
                  wmsBaru={wms('baru')} cqlBaru={cqlSisi('baru')}
                  extent={peta.extent}
                  subLama={`${formatNumber(u.total_lama)} bidang`} subBaru={`${formatNumber(u.total_baru)} bidang`}
                />
              ) : (
                <div className="grid gap-4 lg:grid-cols-2">
                  <PetaSisi id="lama" judul="Sebelum cleansing" sub={`${formatNumber(u.total_lama)} bidang`} wms={wms('lama')} cql={cqlSisi('lama')} extent={peta.extent} refs={refsPeta} />
                  <PetaSisi id="baru" judul="Sesudah cleansing" sub={`${formatNumber(u.total_baru)} bidang`} wms={wms('baru')} cql={cqlSisi('baru')} extent={peta.extent} refs={refsPeta} />
                </div>
              )}
            </div>
          )}

          {/* Daftar bidang */}
          <div className="card p-5 space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-semibold text-slate-900 text-base mr-auto">Daftar bidang</h2>
              <select value={STATUS_BIDANG.some((s) => s.key === filter.kategori) ? filter.kategori : ''}
                onChange={(e) => pilihFilter('', e.target.value)}
                className="h-9 text-sm border border-slate-300 rounded-lg px-2.5 bg-white">
                <option value="">Semua bidang</option>
                {STATUS_BIDANG.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
              </select>
              <select value={filter.jenis}
                onChange={(e) => pilihFilter(e.target.value, STATUS_BIDANG.some((s) => s.key === filter.kategori) ? '' : filter.kategori)}
                className="h-9 text-sm border border-slate-300 rounded-lg px-2.5 bg-white">
                <option value="">Semua jenis anomali</option>
                {(ringkasan?.per_jenis || []).map((j) => <option key={j.kode} value={j.kode}>{j.label}</option>)}
              </select>
              <div className="relative">
                <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input value={cariInput} onChange={(e) => setCariInput(e.target.value)} placeholder="Cari NIB…"
                  className="h-9 text-sm border border-slate-300 rounded-lg pl-8 pr-3 w-44" />
              </div>
            </div>

            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="min-w-full text-xs">
                <thead className="bg-slate-50 text-slate-500">
                  <tr>
                    <th className="text-left font-semibold px-3 py-2">NIB sebelum cleansing</th>
                    <th className="text-left font-semibold px-3 py-2">NIB sesudah cleansing</th>
                    <th className="text-left font-semibold px-3 py-2">Status</th>
                    <th className="text-left font-semibold px-3 py-2">Dicocokkan lewat</th>
                    <th className="text-right font-semibold px-3 py-2">Kemiripan bentuk</th>
                    <th className="text-left font-semibold px-3 py-2">Anomali sebelum cleansing</th>
                    <th className="text-left font-semibold px-3 py-2">Anomali sesudah cleansing</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loadingDaftar && (
                    <tr><td colSpan={7} className="px-3 py-8 text-center text-slate-400"><Loader2 size={16} className="inline animate-spin mr-2" />Memuat…</td></tr>
                  )}
                  {!loadingDaftar && daftar.data.length === 0 && (
                    <tr><td colSpan={7} className="px-3 py-8 text-center text-slate-400">Tidak ada bidang yang sesuai filter.</td></tr>
                  )}
                  {!loadingDaftar && daftar.data.map((r, i) => (
                    <tr key={`${r.lid ?? 'x'}-${r.bid ?? 'x'}-${i}`} className="hover:bg-slate-50">
                      <td className="px-3 py-2 font-mono">{r.nib_lama || <span className="text-slate-300">—</span>}</td>
                      <td className="px-3 py-2 font-mono">{r.nib_baru || <span className="text-slate-300">—</span>}</td>
                      <td className="px-3 py-2"><span className={`text-[11px] px-2 py-0.5 rounded-full ring-1 whitespace-nowrap ${statusCls(r.status)}`}>{statusLabel(r.status)}</span></td>
                      <td className="px-3 py-2 text-slate-600">{r.via ? (r.via === 'nib' ? 'NIB' : 'Letak/bentuk') : '—'}</td>
                      <td className="px-3 py-2 text-right tabular-nums text-slate-600">{r.iou != null ? `${Math.round(r.iou * 100)}%` : '—'}</td>
                      <td className="px-3 py-2"><ChipJenis daftar={r.jenis_lama} warna={warna} /></td>
                      <td className="px-3 py-2"><ChipJenis daftar={r.jenis_baru} warna={warna} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {daftar.meta && daftar.meta.total > 0 && (
              <div className="flex items-center gap-2">
                <button onClick={() => setHalaman((h) => Math.max(1, h - 1))} disabled={halaman <= 1}
                  className="bg-white text-xs border border-slate-300 rounded-lg px-3 py-1.5 text-slate-800 disabled:opacity-40">‹ Sebelumnya</button>
                <button onClick={() => setHalaman((h) => Math.min(daftar.meta.halaman_terakhir, h + 1))} disabled={halaman >= daftar.meta.halaman_terakhir}
                  className="bg-white text-xs border border-slate-300 rounded-lg px-3 py-1.5 text-slate-800 disabled:opacity-40">Berikutnya ›</button>
                <span className="ml-auto text-xs text-slate-500">{formatNumber(daftar.meta.total)} bidang · halaman {daftar.meta.halaman} dari {daftar.meta.halaman_terakhir}</span>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button onClick={() => setTampil('konfigurasi')} className="flex items-center gap-1 text-sm font-medium border border-slate-300 bg-white rounded-lg px-4 py-2.5 text-slate-800 hover:bg-slate-50">
              <ChevronLeft size={15} /> Ubah konfigurasi
            </button>
            <button onClick={() => setTampil('proses')} className="flex items-center gap-1 text-sm font-medium border border-slate-300 bg-white rounded-lg px-4 py-2.5 text-slate-800 hover:bg-slate-50">
              Ringkasan pemrosesan
            </button>
          </div>
        </>
      )}
    </main>
  )
}
import { useState, useMemo } from 'react'
import { MapContainer, TileLayer, CircleMarker, ScaleControl, Popup } from 'react-leaflet'
import {
  MapPin, ChevronLeft, ChevronRight, CheckCircle2, AlertTriangle, X, Info, Loader2, Download,
} from 'lucide-react'
import { apiSurveiLapangan } from '../../api/client.js'
import { formatNumber, formatPercent } from '../../utils/format.js'

/**
 * "Hasil Survei Lapangan" (Opsi B validasi anomali bidang) — meniru alur
 * UI/UX pada files_v4/upload_validasi_anomali.jsx (komponen
 * KonfirmasiLapanganFlow & turunannya), tapi ditulis ulang dengan
 * Tailwind + react-leaflet supaya konsisten dengan konvensi desain
 * Validator.jsx, dan tersambung ke endpoint BACKEND SUNGGUHAN yang sudah
 * ada (POST /validasi/lapangan -> ValidasiAnomaliController::analyzeLapangan
 * -> python_service), bukan endpoint JSON contoh (/api/validasi/lapangan/json)
 * yang dipakai di file mockup-nya.
 *
 * Titik uji (DUMMY_POINTS) masih data contoh (kasus Cibeber) — backend
 * untuk MEMBANGKITKAN titik sampel sungguhan dari hasil deteksi otomatis
 * (tabel validasi_sample_points) belum py ada endpoint-nya, jadi bagian ini
 * sengaja masih dummy sampai endpoint "generate titik uji" tersedia.
 * Perhitungan hasil akhir (accuracy/precision + Wilson CI) TETAP dikirim ke
 * backend sungguhan lewat apiSurveiLapangan(); kalau gagal/py belum jalan,
 * baru jatuh ke perhitungan lokal sebagai cadangan (sama seperti pola
 * "Hasil Analitik Validasi" pada Validator.jsx).
 */

const DUMMY_POINTS = [
  { id: 1, nib: '01026', lokasi: 'Cibeber, Cimahi Tengah', lat: -6.901028, lon: 107.5203, jenis: ['Overlap Gap', 'Bidang Tidak Tepat', 'Luas tidak sesuai SU'] },
  { id: 2, nib: '01027', lokasi: 'Cibeber, Cimahi Tengah', lat: -6.900824, lon: 107.52068, jenis: ['Overlap Gap', 'Bidang Tidak Tepat', 'Luas tidak sesuai SU', 'Bentuk bidang seragam tidak sesuai'] },
  { id: 3, nib: '00208', lokasi: 'Cibeber, Cimahi Tengah', lat: -6.899984, lon: 107.516648, jenis: ['Bidang Tidak Tepat', 'Luas tidak sesuai SU'] },
  { id: 4, nib: '00301', lokasi: 'Cibeber, Cimahi Tengah', lat: -6.895982, lon: 107.527173, jenis: ['Bidang Tidak Tepat'] },
  { id: 5, nib: '00394', lokasi: 'Cibeber, Cimahi Tengah', lat: -6.887083, lon: 107.524489, jenis: ['Overlap Gap', 'Luas tidak sesuai SU'] },
  { id: 6, nib: '01022', lokasi: 'Cibeber, Cimahi Tengah', lat: -6.896698, lon: 107.527169, jenis: ['Bidang Tidak Tepat'] },
  { id: 7, nib: '01023', lokasi: 'Cibeber, Cimahi Tengah', lat: -6.896299, lon: 107.527168, jenis: ['Bidang Tidak Tepat'] },
  { id: 8, nib: 'OBJ-1458', lokasi: 'Cibeber, Cimahi Tengah (objek non bidang)', lat: -6.897699, lon: 107.521134, jenis: ['Non Bidang', 'Di luar ADM'] },
]

function formatCoord(lat, lon) {
  return `${lat.toFixed(6)}, ${lon.toFixed(6)}`
}

function downloadKml(points) {
  const placemarks = points.map((p) => `  <Placemark>
    <name>NIB ${p.nib}</name>
    <description>${p.jenis.join(', ')}</description>
    <Point><coordinates>${p.lon},${p.lat},0</coordinates></Point>
  </Placemark>`).join('\n')

  const kml = `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
<Document>
  <name>Titik Uji Lapangan - Validasi Anomali</name>
${placemarks}
</Document>
</kml>`

  const blob = new Blob([kml], { type: 'application/vnd.google-earth.kml+xml' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = 'titik_uji_lapangan.kml'
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

function downloadCsvMentah(rows) {
  const header = 'nib,lat,lon,jenis_anomali_diklaim,status_lapangan,catatan\n'
  const body = rows.map((r) => [r.nib, r.lat, r.lon, `"${r.jenis}"`, r.status, `"${(r.catatan || '').replace(/"/g, '""')}"`].join(',')).join('\n')
  const blob = new Blob([header + body], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = 'hasil_konfirmasi_lapangan.csv'
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

function csvToFile(rows) {
  const header = 'nib,lat,lon,jenis_anomali_diklaim,status_lapangan,catatan\n'
  const body = rows.map((r) => [r.nib, r.lat, r.lon, `"${r.jenis}"`, r.status, `"${(r.catatan || '').replace(/"/g, '""')}"`].join(',')).join('\n')
  const blob = new Blob([header + body], { type: 'text/csv;charset=utf-8;' })
  return new File([blob], 'hasil_konfirmasi_lapangan.csv', { type: 'text/csv' })
}

/** Confidence interval proporsi (Wilson score interval) — dipakai sebagai cadangan lokal kalau backend/paradigma-api gagal dihubungi. */
function wilsonCi(k, n, z = 1.96) {
  if (!n) return [null, null]
  const phat = k / n
  const denom = 1 + (z * z) / n
  const center = (phat + (z * z) / (2 * n)) / denom
  const margin = (z * Math.sqrt((phat * (1 - phat)) / n + (z * z) / (4 * n * n))) / denom
  return [Math.max(0, center - margin), Math.min(1, center + margin)]
}

function computeStatsLokal(points, confirmations, z = 1.96) {
  const rows = []
  points.forEach((p) => {
    p.jenis.forEach((j) => {
      const c = confirmations[p.id]?.[j]
      if (c?.status) rows.push({ jenis: j, sesuai: c.status === 'ya' })
    })
  })

  const totalN = rows.length
  const totalConfirmed = rows.filter((r) => r.sesuai).length
  const overallAccuracy = totalN ? totalConfirmed / totalN : null
  const overallCi = wilsonCi(totalConfirmed, totalN, z)

  const byJenis = {}
  rows.forEach((r) => {
    if (!byJenis[r.jenis]) byJenis[r.jenis] = { n: 0, confirmed: 0 }
    byJenis[r.jenis].n += 1
    if (r.sesuai) byJenis[r.jenis].confirmed += 1
  })

  const perJenis = Object.entries(byJenis).map(([jenis, d]) => ({
    jenis, n: d.n, confirmed: d.confirmed,
    precision: d.n ? d.confirmed / d.n : null,
    ci: wilsonCi(d.confirmed, d.n, z),
  }))

  return { totalN, totalConfirmed, overallAccuracy, overallCi, perJenis }
}

function getPointStatus(point, confirmations) {
  const conf = confirmations[point.id] || {}
  const answered = point.jenis.filter((j) => conf[j]?.status).length
  if (answered === 0) return 'belum'
  if (answered < point.jenis.length) return 'sebagian'
  return 'selesai'
}

const STATUS_DOT = { belum: 'bg-slate-400', sebagian: 'bg-amber-500', selesai: 'bg-emerald-500' }
const STATUS_BADGE_LAPANGAN = {
  belum: 'bg-slate-100 text-slate-600',
  sebagian: 'bg-amber-50 text-amber-700',
  selesai: 'bg-emerald-50 text-emerald-700',
}
const STATUS_LABEL_LAPANGAN = { belum: 'Belum dikonfirmasi', sebagian: 'Sebagian', selesai: 'Selesai' }

function StatusBadgeLapangan({ status }) {
  return (
    <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium shrink-0 ${STATUS_BADGE_LAPANGAN[status]}`}>
      {STATUS_LABEL_LAPANGAN[status]}
    </span>
  )
}

/** Peta sebaran titik uji, warna marker mengikuti status konfirmasi (belum/sebagian/selesai). */
function PetaTitikUji({ points, getStatus, onSelect, selectedId }) {
  const center = points.length ? [points[0].lat, points[0].lon] : [-6.9, 107.55]
  const warna = { belum: '#94a3b8', sebagian: '#d97706', selesai: '#16a34a' }

  return (
    <div className="card overflow-hidden mb-4">
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-800">
          <MapPin size={14} className="text-emerald-600" /> Peta Sebaran Titik Uji
        </div>
        <div className="flex items-center gap-3 text-[11px] text-slate-500">
          <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-slate-400" /> Belum</span>
          <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-amber-500" /> Sebagian</span>
          <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-emerald-500" /> Selesai</span>
        </div>
      </div>
      <div className="h-[280px]">
        <MapContainer center={center} zoom={16} scrollWheelZoom style={{ height: '100%', width: '100%' }}>
          <TileLayer attribution='&copy; OpenStreetMap contributors' url="/tiles/osm/{z}/{x}/{y}" />
          {points.map((p) => {
            const status = getStatus(p)
            const isSelected = p.id === selectedId
            return (
              <CircleMarker
                key={p.id}
                center={[p.lat, p.lon]}
                radius={isSelected ? 11 : 8}
                weight={isSelected ? 3 : 2}
                pathOptions={{ color: isSelected ? '#2563eb' : '#fff', fillColor: warna[status], fillOpacity: 0.9 }}
                eventHandlers={{ click: () => onSelect(p.id) }}
              >
                <Popup>
                  <b>{p.nib.startsWith('OBJ') ? 'ID Objek' : 'NIB'} {p.nib}</b><br />
                  {p.jenis.length} jenis anomali diklaim
                </Popup>
              </CircleMarker>
            )
          })}
          <ScaleControl position="bottomleft" />
        </MapContainer>
      </div>
      <div className="px-4 py-2 text-[11px] text-slate-400 border-t border-slate-100">
        Klik titik pada peta atau daftar di bawah untuk membuka detail konfirmasi, atau unduh KML untuk navigasi GPS di lapangan.
      </div>
    </div>
  )
}

function DaftarTitikUji({ points, confirmations, onSelect, selectedId }) {
  const getStatus = (p) => getPointStatus(p, confirmations)
  const doneCount = points.filter((p) => getStatus(p) === 'selesai').length

  return (
    <div>
      <PetaTitikUji points={points} getStatus={getStatus} onSelect={onSelect} selectedId={selectedId} />

      <div className="flex items-center justify-between gap-3 mb-3">
        <p className="text-sm text-slate-500">
          Progres: <b className="text-slate-800">{doneCount}</b> / {points.length} titik selesai dikonfirmasi
        </p>
        <div className="w-36 h-2 bg-slate-200 rounded-full overflow-hidden">
          <div className="h-full bg-emerald-500 transition-all" style={{ width: `${(doneCount / points.length) * 100}%` }} />
        </div>
      </div>

      <button
        onClick={() => downloadKml(points)}
        className="w-full mb-3 flex items-center justify-center gap-1.5 text-sm font-semibold text-emerald-700 border border-slate-300 rounded-lg py-2.5 hover:bg-slate-50"
      >
        <Download size={14} /> Unduh KML seluruh titik untuk GPS lapangan (Google Earth, QField, Avenza)
      </button>

      <div className="space-y-2">
        {points.map((p) => (
          <button
            key={p.id}
            onClick={() => onSelect(p.id)}
            className="w-full text-left card p-3.5 flex items-center justify-between gap-3 hover:border-emerald-300"
          >
            <div>
              <p className="text-sm font-semibold text-slate-800">{p.nib.startsWith('OBJ') ? 'ID Objek' : 'NIB'} {p.nib}</p>
              <p className="text-xs text-slate-500 mt-0.5">{p.lokasi}</p>
              <p className="text-[11px] text-slate-400 mt-1">{p.jenis.length} jenis anomali diklaim: {p.jenis.join(', ')}</p>
              <p className="text-[11px] font-mono text-slate-400 mt-1">{formatCoord(p.lat, p.lon)}</p>
            </div>
            <StatusBadgeLapangan status={getStatus(p)} />
          </button>
        ))}
      </div>
    </div>
  )
}

function BarisKonfirmasiYaTidak({ jenis, value, onChange }) {
  const status = value?.status || null
  const catatan = value?.catatan || ''

  return (
    <div className="card p-3.5 mb-2.5">
      <p className="text-sm font-semibold text-slate-800 mb-2">{jenis}</p>
      <div className="flex gap-2 mb-2.5">
        <button
          onClick={() => onChange({ status: 'ya', catatan })}
          className={`flex-1 py-2 rounded-lg text-sm font-semibold border ${status === 'ya' ? 'bg-emerald-50 border-emerald-500 text-emerald-700' : 'border-slate-300 text-slate-500 hover:bg-slate-50'}`}
        >
          Ya, sesuai
        </button>
        <button
          onClick={() => onChange({ status: 'tidak', catatan })}
          className={`flex-1 py-2 rounded-lg text-sm font-semibold border ${status === 'tidak' ? 'bg-red-50 border-red-500 text-red-700' : 'border-slate-300 text-slate-500 hover:bg-slate-50'}`}
        >
          Tidak sesuai
        </button>
      </div>
      <textarea
        placeholder="Catatan (opsional), misalnya kondisi lapangan atau alasan tidak sesuai."
        value={catatan}
        onChange={(e) => onChange({ status, catatan: e.target.value })}
        rows={2}
        className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2 resize-y focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
      />
    </div>
  )
}

function DetailTitikUji({ point, confirmation, onChange, onBack, onSave, currentIndex, total }) {
  const answered = point.jenis.filter((j) => confirmation[j]?.status).length
  const complete = answered === point.jenis.length

  return (
    <div>
      <button onClick={onBack} className="flex items-center gap-1 text-sm font-medium text-emerald-700 hover:text-emerald-800 mb-3">
        <ChevronLeft size={14} /> Kembali ke daftar titik
      </button>

      <div className="flex items-start justify-between gap-3 mb-3">
        <div>
          <p className="text-[11px] text-slate-400">Titik {currentIndex + 1} dari {total}</p>
          <p className="font-bold text-slate-800 text-base">{point.nib.startsWith('OBJ') ? 'ID Objek' : 'NIB'} {point.nib}</p>
          <p className="text-xs text-slate-500">{point.lokasi}</p>
          <p className="text-[11px] font-mono text-slate-400 mt-1">{formatCoord(point.lat, point.lon)}</p>
        </div>
        <p className={`text-xs font-bold ${answered === point.jenis.length ? 'text-emerald-600' : 'text-amber-600'}`}>
          {answered}/{point.jenis.length} terjawab
        </p>
      </div>

      <p className="text-xs text-slate-500 mb-2.5">Konfirmasi tiap jenis anomali yang diklaim sistem untuk bidang ini:</p>

      {point.jenis.map((jenis) => (
        <BarisKonfirmasiYaTidak key={jenis} jenis={jenis} value={confirmation[jenis]} onChange={(val) => onChange(point.id, jenis, val)} />
      ))}

      <button
        onClick={onSave}
        disabled={!complete}
        className={`w-full mt-1.5 py-3 rounded-lg text-sm font-bold ${complete ? 'bg-emerald-600 hover:bg-emerald-700 text-white' : 'bg-slate-200 text-slate-400 cursor-not-allowed'}`}
      >
        {complete ? 'Simpan & lanjut titik berikutnya' : `Lengkapi ${point.jenis.length - answered} jenis lagi`}
      </button>
    </div>
  )
}

function KartuStatistik({ label, value, ci, sub }) {
  return (
    <div className="card p-3.5 flex-1 min-w-[160px]">
      <p className="text-[11px] text-slate-400 font-semibold uppercase tracking-wide">{label}</p>
      <p className="text-2xl font-bold text-slate-800 mt-1">{value}</p>
      {ci && <p className="text-[11px] text-slate-400 mt-1">95% CI: {formatPercent(ci[0] * 100, 1)} - {formatPercent(ci[1] * 100, 1)}</p>}
      {sub && <p className="text-[11px] text-slate-400 mt-1">{sub}</p>}
    </div>
  )
}

function RingkasanHasilLapangan({ points, confirmations, onKembaliDaftar, confidenceLevel }) {
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [saveWarning, setSaveWarning] = useState(null)
  const [sessionInfo, setSessionInfo] = useState(null)
  const [serverResult, setServerResult] = useState(null)

  const rows = useMemo(() => {
    const r = []
    points.forEach((p) => {
      p.jenis.forEach((j) => {
        const c = confirmations[p.id]?.[j] || {}
        r.push({ nib: p.nib, lat: p.lat, lon: p.lon, jenis: j, status: c.status || 'belum_diisi', catatan: c.catatan || '' })
      })
    })
    return r
  }, [points, confirmations])

  const z = confidenceLevel === 0.99 ? 2.576 : confidenceLevel === 0.90 ? 1.645 : 1.96
  const localStats = useMemo(() => computeStatsLokal(points, confirmations, z), [points, confirmations, z])

  // Pakai hasil dari backend (paradigma-api) kalau berhasil tersimpan;
  // jatuh kembali ke perhitungan lokal (identik secara rumus) kalau
  // request ke backend gagal (mis. paradigma-api belum menyala).
  const displayStats = serverResult
    ? {
        overallAccuracy: serverResult.overall_accuracy,
        overallCi: serverResult.overall_accuracy_ci_95,
        perJenis: (serverResult.per_jenis || []).map((d) => ({ jenis: d.label, n: d.n, confirmed: d.confirmed, precision: d.precision, ci: d.ci })),
      }
    : localStats

  const simpanKeBackend = async () => {
    setSaving(true)
    setSaveWarning(null)
    try {
      const file = csvToFile(rows)
      const data = await apiSurveiLapangan(file, confidenceLevel)
      setSessionInfo({ id: data.session_id, waktu: new Date().toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' }) })
      setServerResult(data.result)
      setSaved(true)
    } catch (err) {
      setSaveWarning(
        err?.response?.data?.message
        || 'Tidak dapat terhubung ke layanan validasi (paradigma-api). Menampilkan hasil dari perhitungan lokal sebagai cadangan.'
      )
      setSessionInfo({ id: null, waktu: new Date().toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' }) })
      setSaved(true)
    } finally {
      setSaving(false)
    }
  }

  const confirmedCount = rows.filter((r) => r.status === 'ya').length
  const rejectedCount = rows.filter((r) => r.status === 'tidak').length

  return (
    <div>
      <button onClick={onKembaliDaftar} className="flex items-center gap-1 text-sm font-medium text-emerald-700 hover:text-emerald-800 mb-3">
        <ChevronLeft size={14} /> Kembali ke daftar titik
      </button>

      <h3 className="font-bold text-slate-800 text-base">Hasil Analisis Konfirmasi Lapangan</h3>
      <p className="text-xs text-slate-500 mb-4">
        {rows.length} jenis anomali dikonfirmasi dari {points.length} titik sampel. Karena sampel diambil hanya dari klaim anomali otomatis, metrik yang relevan adalah accuracy dan precision, bukan confusion matrix penuh.
      </p>

      <div className="flex flex-wrap gap-3 mb-5">
        <KartuStatistik
          label="Overall Accuracy"
          value={formatPercent((displayStats.overallAccuracy ?? 0) * 100, 1)}
          ci={displayStats.overallCi}
          sub={`${localStats.totalConfirmed} dari ${localStats.totalN} jenis dikonfirmasi sesuai`}
        />
        <KartuStatistik label="Sesuai" value={formatNumber(confirmedCount)} sub="jenis anomali dikonfirmasi benar" />
        <KartuStatistik label="Tidak sesuai" value={formatNumber(rejectedCount)} sub="jenis anomali dikonfirmasi salah klaim" />
      </div>

      <div className="card overflow-hidden mb-5">
        <div className="px-4 py-3 border-b border-slate-100 font-semibold text-slate-800 text-sm">Precision per Jenis Anomali</div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-slate-500 border-b border-slate-100">
                <th className="px-3 py-2 font-medium">Jenis Anomali</th>
                <th className="px-3 py-2 font-medium text-center">n Disurvei</th>
                <th className="px-3 py-2 font-medium text-center">Dikonfirmasi Sesuai</th>
                <th className="px-3 py-2 font-medium text-right">Precision</th>
                <th className="px-3 py-2 font-medium text-right">95% CI</th>
              </tr>
            </thead>
            <tbody>
              {displayStats.perJenis.map((d) => (
                <tr key={d.jenis} className="border-b border-slate-50">
                  <td className="px-3 py-2 font-medium text-slate-700">{d.jenis}</td>
                  <td className="px-3 py-2 text-center text-slate-600">{d.n}</td>
                  <td className="px-3 py-2 text-center text-emerald-600 font-semibold">{d.confirmed}</td>
                  <td className="px-3 py-2 text-right font-semibold text-slate-800">{formatPercent((d.precision ?? 0) * 100, 1)}</td>
                  <td className="px-3 py-2 text-right text-xs text-slate-500">
                    {d.ci?.[0] != null ? `${formatPercent(d.ci[0] * 100, 1)} - ${formatPercent(d.ci[1] * 100, 1)}` : '-'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card overflow-hidden mb-5">
        <div className="px-4 py-3 border-b border-slate-100 font-semibold text-slate-800 text-sm">Rekap Detail per Titik</div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-slate-500 border-b border-slate-100">
                <th className="px-3 py-2 font-medium">ID / NIB</th>
                <th className="px-3 py-2 font-medium">Jenis Anomali</th>
                <th className="px-3 py-2 font-medium">Status</th>
                <th className="px-3 py-2 font-medium">Catatan</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i} className="border-b border-slate-50">
                  <td className="px-3 py-2 font-medium text-slate-700">{r.nib}</td>
                  <td className="px-3 py-2 text-slate-600">{r.jenis}</td>
                  <td className="px-3 py-2">
                    {r.status === 'ya' && <span className="text-emerald-600 font-semibold">Sesuai</span>}
                    {r.status === 'tidak' && <span className="text-red-600 font-semibold">Tidak sesuai</span>}
                    {r.status === 'belum_diisi' && <span className="text-slate-400">Belum diisi</span>}
                  </td>
                  <td className="px-3 py-2 text-slate-500">{r.catatan || 'Tidak ada catatan'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {saved && sessionInfo && (
        <div className={`flex items-start gap-2 rounded-lg px-4 py-2.5 mb-4 text-sm border ${saveWarning ? 'bg-amber-50 border-amber-200 text-amber-700' : 'bg-emerald-50 border-emerald-200 text-emerald-700'}`}>
          {saveWarning ? <AlertTriangle size={15} className="shrink-0 mt-0.5" /> : <CheckCircle2 size={15} className="shrink-0 mt-0.5" />}
          <span>
            {saveWarning || `Tersimpan sebagai sesi validasi #${sessionInfo.id} pada ${sessionInfo.waktu}. Hasil ini kini tercatat sebagai riwayat validasi Opsi B dan bisa dibuka kembali lewat menu Riwayat Validasi.`}
          </span>
        </div>
      )}

      <div className="flex flex-wrap gap-2.5">
        <button
          onClick={simpanKeBackend}
          disabled={saved || saving}
          className={`flex-1 min-w-[220px] flex items-center justify-center gap-1.5 py-2.5 rounded-lg text-sm font-bold ${saved ? 'bg-slate-200 text-slate-400' : 'bg-emerald-600 hover:bg-emerald-700 text-white'}`}
        >
          {saving && <Loader2 size={14} className="animate-spin" />}
          {saving ? 'Menyimpan...' : saved ? 'Tersimpan sebagai Hasil Validasi' : 'Simpan sebagai Hasil Validasi'}
        </button>
        <button
          onClick={() => downloadCsvMentah(rows)}
          className="flex-1 min-w-[220px] flex items-center justify-center gap-1.5 py-2.5 rounded-lg text-sm font-bold border border-slate-300 text-emerald-700 hover:bg-slate-50"
        >
          <Download size={14} /> Unduh CSV Mentah
        </button>
      </div>
    </div>
  )
}

const LANGKAH_WIZARD_LAPANGAN = ['Pilih Metode', 'Upload & Konfigurasi', 'Proses', 'Hasil']

function IndikatorLangkahLapangan({ langkahAktif }) {
  return (
    <div className="flex items-center gap-2 text-xs sm:text-sm overflow-x-auto mb-4">
      {LANGKAH_WIZARD_LAPANGAN.map((label, i) => {
        const nomor = i + 1
        const aktif = nomor === langkahAktif
        const selesai = nomor < langkahAktif
        return (
          <div key={label} className="flex items-center gap-2 shrink-0">
            {i > 0 && <span className="w-6 sm:w-10 h-px bg-slate-200" />}
            <div className="flex items-center gap-1.5">
              <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-semibold shrink-0 ${
                aktif ? 'bg-emerald-600 text-white' : selesai ? 'bg-emerald-100 text-emerald-600' : 'bg-slate-200 text-slate-500'
              }`}>
                {nomor}
              </span>
              <span className={aktif ? 'text-slate-800 font-medium' : 'text-slate-400'}>{label}</span>
            </div>
          </div>
        )
      })}
    </div>
  )
}

/**
 * Komponen utama "Hasil Survei Lapangan" — dipanggil dari Validator.jsx
 * ketika metode === 'survei_lapangan'. `onKembaliMetode` mengembalikan
 * user ke step 1 (pilih metode validasi).
 */
export default function SurveiLapangan({ onKembaliMetode }) {
  const [view, setView] = useState('list') // list | detail | summary
  const [selectedId, setSelectedId] = useState(null)
  const [confirmations, setConfirmations] = useState({})
  const [confidenceLevel] = useState(0.95)

  const handleChange = (pointId, jenis, val) => {
    setConfirmations((prev) => ({ ...prev, [pointId]: { ...(prev[pointId] || {}), [jenis]: val } }))
  }

  const selectedPoint = DUMMY_POINTS.find((p) => p.id === selectedId)
  const selectedIndex = DUMMY_POINTS.findIndex((p) => p.id === selectedId)

  const allDone = DUMMY_POINTS.every((p) => {
    const c = confirmations[p.id] || {}
    return p.jenis.every((j) => c[j]?.status)
  })

  return (
    <main className="flex-1 p-4 sm:p-6 space-y-4">
      <div>
        <button onClick={onKembaliMetode} className="flex items-center gap-1 text-xs font-medium text-slate-400 hover:text-slate-600 mb-1">
          <ChevronLeft size={12} /> Ganti Metode Validasi
        </button>
        <p className="text-xs font-semibold text-emerald-600 uppercase tracking-wide">Validator Anomali Bidang</p>
        <h1 className="font-bold text-slate-800 text-2xl mt-0.5">Hasil Survei Lapangan</h1>
        <p className="text-sm text-slate-500 mt-0.5">Verifikasi klaim deteksi otomatis terhadap kondisi riil di lapangan, pada titik-titik sampel yang sudah ditentukan.</p>
      </div>

      <IndikatorLangkahLapangan langkahAktif={view === 'summary' ? 4 : 2} />

      <div className="card p-4 sm:p-5">
        <div className="flex items-start justify-between gap-3 mb-4">
          <div>
            <p className="text-xs font-semibold text-emerald-600 uppercase tracking-wide">Konfirmasi Lapangan</p>
            <p className="text-xs text-slate-500 mt-0.5">{DUMMY_POINTS.length} titik dipilih sistem dari hasil deteksi otomatis.</p>
          </div>
        </div>

        {view === 'list' && (
          <>
            <DaftarTitikUji
              points={DUMMY_POINTS}
              confirmations={confirmations}
              onSelect={(id) => { setSelectedId(id); setView('detail') }}
              selectedId={selectedId}
            />
            {allDone && (
              <button
                onClick={() => setView('summary')}
                className="w-full mt-4 flex items-center justify-center gap-1.5 py-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold"
              >
                <CheckCircle2 size={16} /> Semua titik selesai. Lihat ringkasan &amp; unduh
              </button>
            )}
          </>
        )}

        {view === 'detail' && selectedPoint && (
          <DetailTitikUji
            point={selectedPoint}
            confirmation={confirmations[selectedPoint.id] || {}}
            onChange={handleChange}
            onBack={() => setView('list')}
            onSave={() => {
              const nextPoint = DUMMY_POINTS[selectedIndex + 1]
              if (nextPoint) setSelectedId(nextPoint.id)
              else setView('list')
            }}
            currentIndex={selectedIndex}
            total={DUMMY_POINTS.length}
          />
        )}

        {view === 'summary' && (
          <RingkasanHasilLapangan
            points={DUMMY_POINTS}
            confirmations={confirmations}
            onKembaliDaftar={() => setView('list')}
            confidenceLevel={confidenceLevel}
          />
        )}
      </div>

      <div className="card p-4 flex items-start gap-2 text-xs text-slate-500">
        <Info size={14} className="text-slate-400 shrink-0 mt-0.5" />
        Titik uji pada daftar ini masih berupa data contoh (kasus Cibeber) sambil menunggu endpoint pembangkit titik sampel sungguhan dari hasil deteksi otomatis. Perhitungan hasil akhir (accuracy/precision + confidence interval) tetap dikirim ke layanan validasi backend yang sebenarnya.
      </div>
    </main>
  )
}
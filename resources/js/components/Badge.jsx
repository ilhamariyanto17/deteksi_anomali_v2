import { TINGKAT_COLOR, STATUS_COLOR } from '../utils/format.js'

const LABEL = {
  tinggi: 'Tinggi', sedang: 'Sedang', rendah: 'Rendah', tidak_ada: '-',
  detected: 'Detected', verified: 'Verified', assigned: 'Assigned',
  corrected: 'Corrected', approved: 'Approved',
  sudah_diperiksa: 'Sudah Diperiksa', belum_diperiksa: 'Belum Diperiksa',
}

export function TingkatBadge({ tingkat }) {
  const c = TINGKAT_COLOR[tingkat] || TINGKAT_COLOR.tidak_ada
  return (
    <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium ${c.bg} ${c.text}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${c.dot}`} />
      {LABEL[tingkat] || tingkat}
    </span>
  )
}

/** Badge status anomali: HANYA 2 kondisi — "Sehat" (hijau) atau "Anomali"
 *  (merah). Prioritas sumber kebenaran: `status` (kolom `status_anomali` di
 *  backend, nilai 'anomali' vs lainnya — sama persis dengan yang dipakai
 *  ImporShpController utk menghitung total_anomali & filter dropdown).
 *  Kalau `status` tidak dikirim (mis. dari Validator.jsx yang baru
 *  mengirim `tingkat`), fallback ke `tingkat` (tingkat_keparahan tidak_ada
 *  berarti sehat). */
export function StatusAnomaliBadge({ status, tingkat }) {
  const sehat = status != null ? status !== 'anomali' : (!tingkat || tingkat === 'tidak_ada')
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium ${
        sehat ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'
      }`}
    >
      <span className={`w-1.5 h-1.5 rounded-full ${sehat ? 'bg-emerald-500' : 'bg-red-500'}`} />
      {sehat ? 'Non-Anomali' : 'Anomali'}
    </span>
  )
}

export function StatusBadge({ status }) {
  const c = STATUS_COLOR[status] || { bg: 'bg-slate-100', text: 'text-slate-600' }
  return (
    <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${c.bg} ${c.text}`}>
      {LABEL[status] || status || '-'}
    </span>
  )
}

export function PemeriksaanBadge({ status }) {
  const done = status === 'sudah_diperiksa'
  return (
    <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${done ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>
      {LABEL[status] || status}
    </span>
  )
}

/**
 * Menampilkan satu/lebih label jenis anomali (mis. dari ShpFeature.jenis_anomali_label)
 * sebagai chip kecil.
 *
 * Nama Overlap / Gap / Overlap-gap sudah ditentukan di label (lihat namaOverlapGap).
 */
export function JenisAnomaliBadge({ labels }) {
  const list = Array.isArray(labels) ? labels : (labels ? [labels] : [])
  if (list.length === 0) {
    return <span className="text-emerald-600 font-medium text-xs">Non-Anomali</span>
  }
  return (
    <div className="flex flex-wrap gap-1">
      {list.map((l) => (
        <span key={l} className="inline-flex px-1.5 py-0.5 rounded text-[10px] font-medium bg-red-50 text-red-700 border border-red-100">
          {l}
        </span>
      ))}
    </div>
  )
}
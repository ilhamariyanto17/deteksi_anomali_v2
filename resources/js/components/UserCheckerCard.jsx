import { MapPin, Landmark, ClipboardCheck, Clock, ChevronRight } from 'lucide-react'
import { formatNumber } from '../utils/format.js'

function inisial(nama) {
  if (!nama) return '?'
  return nama
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((s) => s[0]?.toUpperCase())
    .join('')
}

function formatTanggalWaktu(iso) {
  if (!iso) return '-'
  try {
    const d = new Date(iso)
    const tanggal = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' }).format(d)
    const jam = new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta', hour12: false }).format(d)
    return `${tanggal} ${jam} WIB`
  } catch {
    return '-'
  }
}

/**
 * Kartu "User Checker" di beranda — profil ringkas checker yang login beserta
 * wilayah tugas & ringkasan pengecekannya (lihat BerandaController::checkerInfo).
 * `checker` null kalau user yang login BUKAN role checker (mis. admin/validator)
 * — kartu menampilkan state kosong yang jelas, bukan disembunyikan begitu
 * saja, supaya tidak membingungkan kenapa kartunya "hilang".
 */
export default function UserCheckerCard({ checker, subtitle, historyHref = '#' }) {
  if (!checker) {
    return (
      <div className="card p-4 h-full flex flex-col items-center justify-center text-center text-slate-400">
        <ClipboardCheck size={28} className="mb-2 text-slate-300" />
        <p className="text-xs">Panel ini khusus untuk akun bertipe checker.</p>
      </div>
    )
  }

  const baris = [
    { icon: Landmark, label: 'Kantor', value: checker.kantah_nama ?? '-' },
    { icon: MapPin, label: 'Wilayah Kerja', value: checker.wilayah ?? '-' },
    { icon: ClipboardCheck, label: 'Total Diperiksa', value: `${formatNumber(checker.total_diperiksa)} bidang` },
    { icon: Clock, label: 'Terakhir Update', value: formatTanggalWaktu(checker.terakhir_update) },
  ]

  return (
    <div className="card p-4 h-full flex flex-col">
      <h2 className="font-semibold text-slate-800 text-sm mb-1">User Checker</h2>
      <p className="text-[11px] text-slate-400 mb-3">Pengecekan di {checker.wilayah ?? '-'}</p>

      <div className="flex items-center gap-3 mb-3">
        <div className="w-11 h-11 rounded-full bg-blue-100 text-blue-700 font-semibold text-sm flex items-center justify-center shrink-0">
          {inisial(checker.nama)}
        </div>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-slate-800 truncate">{checker.nama}</p>
          <p className="text-[11px] text-slate-400 truncate">{subtitle ?? '\u00A0'}</p>
          <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded text-[10px] font-medium bg-blue-50 text-blue-700">{checker.role}</span>
        </div>
      </div>

      <ul className="space-y-1.5 flex-1">
        {baris.map((b) => (
          <li key={b.label} className="flex items-center justify-between gap-2 text-xs">
            <span className="flex items-center gap-1.5 text-slate-400 shrink-0">
              <b.icon size={12} />
              {b.label}
            </span>
            <span className="text-slate-700 font-medium text-right truncate">{b.value}</span>
          </li>
        ))}
      </ul>

      <a href={historyHref} className="text-xs text-blue-600 font-medium flex items-center gap-0.5 hover:underline mt-3 pt-3 border-t border-slate-100">
        Lihat Riwayat Pengecekan <ChevronRight size={14} />
      </a>
    </div>
  )
}
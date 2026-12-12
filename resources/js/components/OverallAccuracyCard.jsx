import { Info, ChevronRight } from 'lucide-react'
import { formatNumber } from '../utils/format.js'

const RADIUS = 52
const STROKE = 10
const CIRCUMFERENCE = 2 * Math.PI * RADIUS

function labelKualitas(pct) {
  if (pct == null) return { teks: null, warna: '#94A3B8', trek: '#F1F5F9' }
  if (pct >= 90) return { teks: 'Sangat Baik', warna: '#10B981', trek: '#D1FAE5' }
  if (pct >= 75) return { teks: 'Baik', warna: '#F59E0B', trek: '#FEF3C7' }
  return { teks: 'Perlu Perhatian', warna: '#EF4444', trek: '#FEE2E2' }
}

/**
 * Kartu "Overall Accuracy" di beranda — donut tingkat kesepakatan checker
 * (shp_features) vs validator (shp_features_validasi), diakumulasi dari
 * HASIL TERBARU tiap pasangan project yang pernah divalidasi di kantah ini
 * (lihat BerandaController::akurasiValidasi() — satu pasangan project
 * dihitung SEKALI pakai hasil terbarunya, rerun lama untuk pasangan yang
 * sama tidak ikut dijumlahkan supaya totalnya tidak berkali-lipat dari
 * jumlah bidang tanah yang sebenarnya ada). Lihat catatan ASUMSI skema di
 * akurasiValidasi() — kalau backend belum bisa menghitungnya (belum ada
 * riwayat validasi sama sekali), `akurasi` berisi semua null dan kartu ini
 * menampilkan state "Data belum tersedia" alih-alih angka palsu.
 *
 * PENTING soal arti angka ini (lihat juga docblock akurasiValidasi()):
 * "Benar" = jumlah bidang yang checker & validator SEPAKAT — baik sepakat
 * ANOMALI maupun sepakat SEHAT. Karena mayoritas bidang di data nyata
 * memang sehat di kedua sisi, persentasenya wajar terlihat tinggi. Ini
 * BUKAN "persentase bidang non-anomali" semata — tooltip di bawah
 * menjelaskan definisi ini ke pengguna.
 */
export default function OverallAccuracyCard({ akurasi, detailHref = '#' }) {
  const pct = akurasi?.persentase ?? null
  const { teks: labelTeks, warna, trek } = labelKualitas(pct)
  const dashOffset = pct == null ? CIRCUMFERENCE : CIRCUMFERENCE * (1 - pct / 100)
  const jumlahValidasi = akurasi?.jumlah_validasi ?? 0

  return (
    <div className="card p-4 h-full flex flex-col">
      <div className="flex items-center gap-1">
        <h2 className="font-semibold text-slate-800 text-sm">Overall Accuracy</h2>
        <span className="group relative inline-flex">
          <Info size={12} className="text-slate-300 cursor-help" />
          <span className="pointer-events-none absolute left-1/2 -translate-x-1/2 bottom-full mb-1.5 w-56 rounded-lg bg-slate-800 text-white text-[10px] leading-snug px-2.5 py-2 opacity-0 group-hover:opacity-100 transition-opacity z-10">
            Persentase bidang yang statusnya SEPAKAT antara checker & validator
            (sama-sama anomali ATAU sama-sama sehat). Dihitung dari HASIL
            TERBARU tiap pasangan project yang pernah divalidasi di kantah
            ini (rerun lama untuk pasangan yang sama tidak dihitung dobel) —
            bukan hanya persentase bidang non-anomali.
          </span>
        </span>
      </div>
      <p className="text-[11px] text-slate-400 mb-2">
        Kesepakatan Checker vs Validator{jumlahValidasi > 0 ? ` \u00b7 ${jumlahValidasi} pasangan project` : ''}
      </p>

      <div className="flex-1 flex flex-col items-center justify-center py-1">
        <div className="relative w-[132px] h-[132px]">
          <svg viewBox="0 0 132 132" className="w-full h-full -rotate-90">
            <circle cx="66" cy="66" r={RADIUS} fill="none" stroke={trek} strokeWidth={STROKE} />
            {pct != null && (
              <circle
                cx="66" cy="66" r={RADIUS} fill="none"
                stroke={warna}
                strokeWidth={STROKE}
                strokeLinecap="round"
                strokeDasharray={CIRCUMFERENCE}
                strokeDashoffset={dashOffset}
              />
            )}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-xl font-bold text-slate-800">{pct != null ? `${pct.toFixed(2).replace('.', ',')}%` : '-'}</span>
            <span className="text-[10px] text-slate-400">Akurasi</span>
          </div>
        </div>
        {labelTeks && (
          <span className="mt-2 px-2 py-0.5 rounded-full text-[11px] font-medium">
            {/* {labelTeks} */}
          </span>
        )}
      </div>

      {akurasi?.total ? (
        <div className="grid grid-cols-3 gap-1 text-center pt-2 border-t border-slate-100">
          <div>
            <p className="text-sm font-bold text-emerald-600">{formatNumber(akurasi.benar)}</p>
            <p className="text-[10px] text-slate-400">Benar</p>
          </div>
          <div>
            <p className="text-sm font-bold text-red-500">{formatNumber(akurasi.salah)}</p>
            <p className="text-[10px] text-slate-400">Salah</p>
          </div>
          <div>
            <p className="text-sm font-bold text-slate-700">{formatNumber(akurasi.total)}</p>
            <p className="text-[10px] text-slate-400">Total</p>
          </div>
        </div>
      ) : (
        <p className="text-[11px] text-slate-400 text-center pt-2 border-t border-slate-100">Data belum tersedia</p>
      )}

      <a href={detailHref} className="text-xs text-blue-600 font-medium flex items-center gap-0.5 hover:underline mt-2 justify-center">
        Lihat Detail Validasi <ChevronRight size={14} />
      </a>
    </div>
  )
}
const RADIUS = 52
const STROKE = 10
const CIRCUMFERENCE = 2 * Math.PI * RADIUS

/**
 * Kartu "Overall Accuracy" di Landing Beranda — HANYA menampilkan lingkaran
 * (donut) persentase kesepakatan checker vs validator, tanpa badge kualitas
 * ("Sangat Baik"/"Baik"/dst) dan tanpa rincian Benar/Salah/Total. Angka
 * totalnya sudah diwakili baris "Total Akurasi" yang dipindah ke sini dari
 * AkurasiPerJenisTable (lihat AkurasiPerJenisTable.jsx).
 */
export default function OverallAccuracyRing({ akurasi }) {
  const pct = akurasi?.persentase ?? null
  const dashOffset = pct == null ? CIRCUMFERENCE : CIRCUMFERENCE * (1 - pct / 100)

  return (
    <div className="card p-4">
      <h2 className="font-semibold text-slate-800 text-sm">Overall Accuracy</h2>
      <p className="text-[11px] text-slate-400 mb-2">Kesepakatan Checker vs Validator</p>

      <div className="flex flex-col items-center justify-center py-2">
        <div className="relative w-[132px] h-[132px]">
          <svg viewBox="0 0 132 132" className="w-full h-full -rotate-90">
            <circle cx="66" cy="66" r={RADIUS} fill="none" stroke="#F1F5F9" strokeWidth={STROKE} />
            {pct != null && (
              <circle
                cx="66" cy="66" r={RADIUS} fill="none"
                stroke="#2563EB"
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
      </div>
    </div>
  )
}
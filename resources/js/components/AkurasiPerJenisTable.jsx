import { formatPercent } from '../utils/format.js'

const WARNA_JENIS = {
  overlap_gap: '#E53935',
  non_bidang: '#8E24AA',
  luar_adm: '#3949AB',
  bidang_tdk_tepat: '#00897B',
  luas_tdk_sesuai_su: '#FB8C00',
  bentuk_tdk_seragam: '#6D4C41',
  luas_tdk_wajar: '#546E7A',
  non_anomali: '#64748B',
}

function BarAkurasi({ pct }) {
  const p = pct ?? 0
  const warna = p >= 90 ? '#059669' : p >= 75 ? '#D97706' : '#DC2626'
  return (
    <div className="flex items-center gap-2 min-w-[120px]">
      <div className="flex-1 h-1.5 rounded-full bg-slate-100 overflow-hidden">
        <div className="h-full rounded-full" style={{ width: `${Math.min(100, p)}%`, backgroundColor: warna }} />
      </div>
      <span className="text-xs font-semibold text-slate-700 w-12 text-right">{formatPercent(pct, 2)}</span>
    </div>
  )
}

/**
 * Kartu "Akurasi per 7 Jenis Anomali" — HANYA menampilkan persentase akurasi
 * (tanpa kolom Total Data/Benar/Salah): satu baris per jenis anomali
 * (satu-lawan-semua, lihat catatan di BerandaController::akurasiValidasi())
 * dan baris "Non Anomali" (bidang yang sama-sama dinilai TIDAK anomali oleh
 * checker & validator). Baris "Total Akurasi" TIDAK ditampilkan di sini lagi
 * — total keseluruhannya sudah diwakili lingkaran "Overall Accuracy" di
 * sebelahnya (lihat OverallAccuracyRing.jsx & LandingBeranda.jsx).
 */
export default function AkurasiPerJenisTable({ akurasi }) {
  const daftar = akurasi?.akurasi_per_jenis ?? []
  const nonAnomali = akurasi?.non_anomali ?? null
  const ada = daftar.length > 0

  return (
    <div className="card p-4 h-full flex flex-col">
      <h2 className="font-semibold text-slate-800 text-sm">Akurasi per 7 Jenis Anomali</h2>

      {!ada ? (
        <p className="text-[11px] text-slate-400 text-center py-6">Data belum tersedia</p>
      ) : (
        <div className="overflow-x-auto flex-1">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-slate-500">
                <th className="px-2 py-1.5 text-left font-medium border-b border-slate-100">No.</th>
                <th className="px-2 py-1.5 text-left font-medium border-b border-slate-100">Jenis Anomali</th>
                <th className="px-2 py-1.5 text-left font-medium border-b border-slate-100">Akurasi</th>
              </tr>
            </thead>
            <tbody>
              {daftar.map((d, i) => (
                <tr key={d.kode} className="border-b border-slate-50">
                  <td className="px-2 py-1.5 text-slate-400">{i + 1}.</td>
                  <td className="px-2 py-1.5 font-medium text-slate-700">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: WARNA_JENIS[d.kode] || '#94A3B8' }} />
                      {d.label}
                    </span>
                  </td>
                  <td className="px-2 py-1.5">{d.total > 0 ? <BarAkurasi pct={d.akurasi} /> : <span className="text-slate-300 text-[11px]">-</span>}</td>
                </tr>
              ))}

              {nonAnomali && (
                <tr className="border-b border-slate-50">
                  <td className="px-2 py-1.5 text-slate-400">{daftar.length + 1}.</td>
                  <td className="px-2 py-1.5 font-medium text-slate-700">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: WARNA_JENIS.non_anomali }} />
                      {nonAnomali.label}
                    </span>
                  </td>
                  <td className="px-2 py-1.5">{nonAnomali.total > 0 ? <BarAkurasi pct={nonAnomali.akurasi} /> : <span className="text-slate-300 text-[11px]">-</span>}</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
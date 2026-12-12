import { Info, BarChart3, Target, Gauge, ShieldCheck, ListChecks } from 'lucide-react'
import { formatNumber, formatPercent } from '../utils/format.js'

function labelKualitas(pct) {
  if (pct == null) return { teks: null, warna: '#94A3B8', bg: '#F1F5F9' }
  if (pct >= 90) return { teks: 'Sangat Baik', warna: '#059669', bg: '#D1FAE5' }
  if (pct >= 75) return { teks: 'Baik', warna: '#D97706', bg: '#FEF3C7' }
  return { teks: 'Perlu Perhatian', warna: '#DC2626', bg: '#FEE2E2' }
}

function MetrikItem({ icon: Icon, label, value }) {
  return (
    <div className="flex items-center gap-2.5 py-2">
      <div className="w-7 h-7 rounded-md bg-slate-50 flex items-center justify-center shrink-0">
        <Icon size={14} className="text-slate-400" />
      </div>
      <div>
        <p className="text-[10px] text-slate-400">{label}</p>
        <p className="text-sm font-bold text-slate-800">{value}</p>
      </div>
    </div>
  )
}

/**
 * Kartu "Overall Accuracy" — rangkuman kesepakatan Checker vs Validator
 * gabungan seluruh pasangan project di kantah ini (lihat
 * BerandaController::akurasiValidasi()): ringkasan akurasi + confusion
 * matrix (2x2: Anomali/Non Anomali) + metrik turunannya (Precision, Recall,
 * F1-Score, Specificity, NPV). Ditampilkan berdampingan dengan
 * AkurasiPerJenisTable di Landing Beranda (lihat LandingBeranda.jsx).
 */
export default function OverallAccuracyDetail({ akurasi }) {
  const pct = akurasi?.persentase ?? null
  const { teks: labelTeks, warna, bg } = labelKualitas(pct)
  const jumlahValidasi = akurasi?.jumlah_validasi ?? 0
  const ada = akurasi?.total ? true : false

  const tp = akurasi?.tp ?? 0
  const fp = akurasi?.fp ?? 0
  const fn = akurasi?.fn ?? 0
  const tn = akurasi?.tn ?? 0
  const baris1Total = tp + fp
  const baris2Total = fn + tn
  const kolom1Total = tp + fn
  const kolom2Total = fp + tn
  const totalMatrix = tp + fp + fn + tn

  return (
    <div className="card p-4 h-full flex flex-col">
      <div className="flex items-center gap-1">
        <h2 className="font-semibold text-slate-800 text-sm">Overall Accuracy</h2>
        <span className="group relative inline-flex">
          <Info size={12} className="text-slate-300 cursor-help" />
          <span className="pointer-events-none absolute left-1/2 -translate-x-1/2 bottom-full mb-1.5 w-56 rounded-lg bg-slate-800 text-white text-[10px] leading-snug px-2.5 py-2 opacity-0 group-hover:opacity-100 transition-opacity z-10">
            Persentase bidang yang statusnya SEPAKAT antara checker & validator
            (sama-sama anomali ATAU sama-sama sehat), dihitung dari HASIL
            TERBARU tiap pasangan project yang pernah divalidasi di kantah ini.
          </span>
        </span>
      </div>
      <p className="text-[11px] text-slate-400 mb-3">
        Evaluasi kesepakatan antara hasil Checker dan Validator
        {jumlahValidasi > 0 ? ` dalam ${jumlahValidasi} pasangan project` : ''}
      </p>

      {!ada ? (
        <p className="text-[11px] text-slate-400 text-center py-6">Data belum tersedia</p>
      ) : (
        <div className="flex-1 flex flex-col gap-4">
          <div className="grid grid-cols-1 md:grid-cols-[180px_1fr] gap-4">
            {/* Akurasi */}
            <div className="rounded-xl p-4 flex flex-col items-center justify-center text-center" style={{ backgroundColor: '#F0FDF9' }}>
              <p className="text-xs font-medium text-slate-500 mb-1">Akurasi</p>
              <p className="text-3xl font-bold" style={{ color: warna }}>{formatPercent(pct, 2)}</p>
              {labelTeks && (
                <span className="mt-2 px-2.5 py-0.5 rounded-full text-[11px] font-medium" style={{ backgroundColor: bg, color: warna }}>
                  {labelTeks}
                </span>
              )}
              <p className="text-[11px] text-slate-500 mt-3 leading-snug">
                Artinya {formatPercent(pct, 2)} bidang tanah hasilnya sesuai antara Checker dan Validator.
              </p>
            </div>

            {/* Stat boxes */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 content-start">
              <div className="border border-slate-100 rounded-lg py-2.5 text-center">
                <p className="text-lg font-bold text-emerald-600">{formatNumber(akurasi.benar)}</p>
                <p className="text-[10px] text-slate-400">Benar</p>
              </div>
              <div className="border border-slate-100 rounded-lg py-2.5 text-center">
                <p className="text-lg font-bold text-red-500">{formatNumber(akurasi.salah)}</p>
                <p className="text-[10px] text-slate-400">Salah</p>
              </div>
              <div className="border border-slate-100 rounded-lg py-2.5 text-center">
                <p className="text-lg font-bold text-slate-700">{formatNumber(akurasi.total)}</p>
                <p className="text-[10px] text-slate-400">Total Data</p>
              </div>
              <div className="border border-slate-100 rounded-lg py-2.5 text-center">
                <p className="text-lg font-bold text-amber-600">{formatPercent(akurasi.tingkat_kesalahan, 2)}</p>
                <p className="text-[10px] text-slate-400">Tingkat Kesalahan</p>
              </div>

              {/* Confusion Matrix */}
              <div className="col-span-2 sm:col-span-4 mt-1">
                <p className="text-xs font-semibold text-slate-700 mb-1.5">Confusion Matrix</p>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="text-slate-500">
                        <th className="px-2 py-1.5 text-left font-medium"></th>
                        <th className="px-2 py-1.5 text-left font-medium"></th>
                        <th className="px-2 py-1.5 text-center font-medium border-b border-slate-100">Validator</th>
                        <th className="px-2 py-1.5 text-center font-medium border-b border-slate-100">Non Anomali</th>
                        <th className="px-2 py-1.5 text-center font-medium border-b border-slate-100">Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td rowSpan={2} className="px-2 py-1.5 text-slate-500 align-middle font-medium border-r border-slate-100">Checker</td>
                        <td className="px-2 py-1.5 text-slate-600">Anomali</td>
                        <td className="px-2 py-1.5 text-center font-semibold" style={{ backgroundColor: '#D1FAE5', color: '#059669' }}>{formatNumber(tp)}</td>
                        <td className="px-2 py-1.5 text-center text-slate-600">{formatNumber(fp)}</td>
                        <td className="px-2 py-1.5 text-center text-slate-500">{formatNumber(baris1Total)}</td>
                      </tr>
                      <tr>
                        <td className="px-2 py-1.5 text-slate-600 border-t border-slate-50">Non Anomali</td>
                        <td className="px-2 py-1.5 text-center text-slate-600 border-t border-slate-50">{formatNumber(fn)}</td>
                        <td className="px-2 py-1.5 text-center font-semibold border-t border-slate-50" style={{ backgroundColor: '#D1FAE5', color: '#059669' }}>{formatNumber(tn)}</td>
                        <td className="px-2 py-1.5 text-center text-slate-500 border-t border-slate-50">{formatNumber(baris2Total)}</td>
                      </tr>
                      <tr className="border-t border-slate-100">
                        <td colSpan={2} className="px-2 py-1.5 text-slate-500 font-medium">Total</td>
                        <td className="px-2 py-1.5 text-center text-slate-500">{formatNumber(kolom1Total)}</td>
                        <td className="px-2 py-1.5 text-center text-slate-500">{formatNumber(kolom2Total)}</td>
                        <td className="px-2 py-1.5 text-center text-slate-700 font-medium">{formatNumber(totalMatrix)}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
                <p className="text-[10px] text-slate-400 mt-1.5">
                  Nilai di diagonal ({formatNumber(tp)} dan {formatNumber(tn)}) adalah prediksi yang benar.
                </p>
              </div>
            </div>
          </div>

          {/* Metrik Lainnya */}
          <div className="border-t border-slate-100 pt-3">
            <p className="text-xs font-semibold text-slate-700 mb-1">Metrik Lainnya</p>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-x-3">
              <MetrikItem icon={BarChart3} label="Precision" value={formatPercent(akurasi.precision, 2)} />
              <MetrikItem icon={Target} label="Recall" value={formatPercent(akurasi.recall, 2)} />
              <MetrikItem icon={Gauge} label="F1-Score" value={formatPercent(akurasi.f1, 2)} />
              <MetrikItem icon={ShieldCheck} label="Specificity" value={formatPercent(akurasi.specificity, 2)} />
              <MetrikItem icon={ListChecks} label="NPV" value={formatPercent(akurasi.npv, 2)} />
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
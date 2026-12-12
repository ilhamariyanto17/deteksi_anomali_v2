import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { FileText, FileSpreadsheet, TrendingDown, ArrowRight } from 'lucide-react'
import { apiGet } from '../../api/client.js'
import { formatNumber, formatPercent } from '../../utils/format.js'
import TrendAnomaliChart from '../../components/TrendAnomaliChart.jsx'

const JENIS_LAPORAN = [
  'Laporan Ringkasan Nasional', 'Laporan per Provinsi/Kantor', 'Laporan per Jenis Anomali',
  'Laporan Kinerja Petugas', 'Laporan Hasil Perbaikan', 'Laporan Bulanan',
]

export default function LaporanPublic() {
  const navigate = useNavigate()
  const [beranda, setBeranda] = useState(null)

  useEffect(() => { apiGet('/beranda').then(setBeranda) }, [])

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12 space-y-12">
      <section className="text-center max-w-2xl mx-auto">
        <div className="w-14 h-14 rounded-2xl bg-amber-100 text-amber-600 flex items-center justify-center mx-auto mb-4">
          <FileText size={26} />
        </div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900">Laporan &amp; Monitoring</h1>
        <p className="text-sm text-slate-500 mt-3 leading-relaxed">
          Pantau perkembangan penanganan anomali bidang tanah secara nasional, dan unduh laporan
          resmi dalam format PDF atau Excel melalui dashboard petugas.
        </p>
      </section>

      {beranda && (
        <section className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 card p-5">
            <h2 className="font-semibold text-slate-800 text-sm mb-1">Tren Penurunan Anomali Nasional (6 Bulan Terakhir)</h2>
            <TrendAnomaliChart data={beranda.trend_anomali} />
          </div>
          <div className="card p-5 flex flex-col justify-center items-center text-center bg-gradient-to-br from-emerald-50 to-white">
            <TrendingDown size={28} className="text-emerald-600 mb-2" />
            <p className="text-xs text-slate-500">Progres perbaikan keseluruhan</p>
            <p className="text-3xl font-bold text-emerald-600 mt-1">{formatPercent(beranda.progres_perbaikan_pct, 1)}</p>
            <p className="text-[11px] text-slate-400 mt-1">dari target {beranda.target_tahun_pct}% tahun ini</p>
          </div>
        </section>
      )}

      <section>
        <h2 className="text-lg font-bold text-slate-900 mb-4">Jenis Laporan yang Tersedia</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {JENIS_LAPORAN.map((j) => (
            <div key={j} className="card p-4 flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                <FileSpreadsheet size={17} />
              </div>
              <p className="text-sm font-medium text-slate-700">{j}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="bg-navy-900 rounded-2xl p-8 sm:p-10 text-center">
        <h2 className="text-white text-xl font-bold">Akses laporan lengkap di dashboard petugas</h2>
        <p className="text-slate-300 text-sm mt-2 max-w-lg mx-auto">
          Petugas dan operator dapat membuat, menyaring, dan mengunduh laporan sesuai wilayah, periode, dan jenis anomali.
        </p>
        <button onClick={() => navigate('/login')} className="mt-6 inline-flex items-center gap-2 bg-amber-500 hover:bg-amber-600 text-navy-900 font-semibold text-sm px-6 py-3 rounded-lg">
          Masuk ke Dashboard <ArrowRight size={16} />
        </button>
      </section>
    </div>
  )
}

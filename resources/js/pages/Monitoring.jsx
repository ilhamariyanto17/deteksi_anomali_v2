import { useEffect, useState } from 'react'
import { ClipboardList, CheckCircle2, Loader2, CircleDashed } from 'lucide-react'
import { apiGet } from '../api/client.js'
import { formatNumber, formatPercent } from '../utils/format.js'
import ProgressBar from '../components/ProgressBar.jsx'
import StatCard from '../components/StatCard.jsx'
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from 'recharts'

const STATUS_COLORS = { Detected: '#DC2626', Verified: '#F59E0B', Assigned: '#2563EB', Corrected: '#7C3AED', Approved: '#16A34A' }

export default function Monitoring() {
  const [data, setData] = useState(null)

  useEffect(() => { apiGet('/monitoring').then(setData) }, [])

  if (!data) return <main className="flex-1 flex items-center justify-center text-sm text-slate-400">Memuat data monitoring...</main>

  return (
    <main className="flex-1 p-4 sm:p-6 space-y-4">
      <div>
        <h1 className="text-lg font-bold text-slate-900">Monitoring Progres Pekerjaan</h1>
        <p className="text-xs text-slate-500">Pantau perkembangan penyelesaian tugas verifikasi dan perbaikan anomali</p>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <StatCard icon={ClipboardList} color="blue" label="Total Tugas" value={formatNumber(data.total_tugas)} />
        <StatCard icon={CheckCircle2} color="green" label="Sudah Dikerjakan" value={formatNumber(data.sudah_dikerjakan.jumlah)} sub={formatPercent(data.sudah_dikerjakan.persen)} />
        <StatCard icon={Loader2} color="amber" label="Dalam Proses" value={formatNumber(data.dalam_proses.jumlah)} sub={formatPercent(data.dalam_proses.persen)} />
        <StatCard icon={CircleDashed} color="slate" label="Belum Dikerjakan" value={formatNumber(data.belum_dikerjakan.jumlah)} sub={formatPercent(data.belum_dikerjakan.persen)} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="card p-4">
          <h2 className="font-semibold text-slate-800 text-sm mb-3">Progres per Status</h2>
          <div className="relative w-40 h-40 mx-auto">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={data.progres_per_status} dataKey="jumlah" nameKey="status" innerRadius="65%" outerRadius="100%" paddingAngle={2} stroke="none">
                  {data.progres_per_status.map((d) => <Cell key={d.status} fill={STATUS_COLORS[d.status]} />)}
                </Pie>
                <Tooltip formatter={(v) => formatNumber(v)} contentStyle={{ fontSize: 12, borderRadius: 8 }} />
              </PieChart>
            </ResponsiveContainer>
            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
              <span className="text-xl font-bold text-slate-800">{formatNumber(data.total_tugas)}</span>
              <span className="text-[10px] text-slate-500">Total</span>
            </div>
          </div>
          <ul className="mt-3 space-y-1 text-xs">
            {data.progres_per_status.map((d) => (
              <li key={d.status} className="flex justify-between items-center">
                <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full" style={{ backgroundColor: STATUS_COLORS[d.status] }} />{d.status}</span>
                <span className="text-slate-500">{formatNumber(d.jumlah)} ({formatPercent(d.persen, 1)})</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="card p-4">
          <h2 className="font-semibold text-slate-800 text-sm mb-3">Progres per Kecamatan</h2>
          <ul className="space-y-3">
            {data.progres_per_kecamatan.map((k) => (
              <li key={k.nama}>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-slate-600 font-medium">{k.nama}</span>
                  <span className="text-slate-500">{formatPercent(k.progres_persen, 1)}</span>
                </div>
                <ProgressBar value={k.progres_persen} colorClass="bg-blue-500" />
              </li>
            ))}
          </ul>
          <a href="#" className="inline-block mt-3 text-xs text-blue-600 font-medium hover:underline">Lihat semua kecamatan &rarr;</a>
        </div>

        <div className="card p-4 overflow-x-auto">
          <h2 className="font-semibold text-slate-800 text-sm mb-3">Kinerja Petugas</h2>
          <table className="w-full text-xs">
            <thead>
              <tr className="text-slate-400 text-left border-b border-slate-100">
                <th className="py-1.5 font-medium">Petugas</th>
                <th className="py-1.5 font-medium text-right">Tugas</th>
                <th className="py-1.5 font-medium text-right">Selesai</th>
                <th className="py-1.5 font-medium text-right">Produktivitas</th>
              </tr>
            </thead>
            <tbody>
              {data.kinerja_petugas.map((p) => (
                <tr key={p.nama} className="border-b border-slate-50 last:border-0">
                  <td className="py-2 text-slate-700 font-medium">{p.nama}</td>
                  <td className="py-2 text-right text-slate-500">{formatNumber(p.tugas)}</td>
                  <td className="py-2 text-right text-slate-500">{formatNumber(p.selesai)}</td>
                  <td className="py-2 text-right font-semibold text-emerald-600">{formatPercent(p.produktivitas, 1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <a href="#" className="inline-block mt-3 text-xs text-blue-600 font-medium hover:underline">Lihat detail kinerja &rarr;</a>
        </div>
      </div>
    </main>
  )
}

import { useEffect, useState } from 'react'
import { ClipboardList, CheckCircle2, Loader2, CircleDashed, ListChecks } from 'lucide-react'
import Topbar from '../../components/Topbar.jsx'
import { apiGet } from '../../api/client.js'
import { formatNumber, formatPercent } from '../../utils/format.js'
import StatCard from '../../components/StatCard.jsx'
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from 'recharts'

const STATUS_COLORS = { Detected: '#DC2626', Verified: '#F59E0B', Assigned: '#2563EB', Corrected: '#7C3AED', Approved: '#16A34A' }

export default function Monitoring() {
  const [data, setData] = useState(null)

  useEffect(() => { apiGet('/monitoring').then(setData) }, [])

  if (!data) return <main className="flex-1 flex items-center justify-center text-sm text-slate-400">Memuat data monitoring...</main>

  return (
    <>
      <Topbar title="Monitoring (Progres Pekerjaan)" showFilters searchPlaceholder="" onSearchChange={undefined} />
      <main className="flex-1 p-4 sm:p-6 space-y-4">
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          <StatCard icon={ClipboardList} color="blue" label="Total Tugas" value={formatNumber(data.total_tugas)} />
          <StatCard icon={CheckCircle2} color="green" label="Sudah Dikerjakan" value={formatPercent(data.sudah_dikerjakan.persen)} sub={`${formatNumber(data.sudah_dikerjakan.jumlah)} bidang`} />
          <StatCard icon={Loader2} color="amber" label="Dalam Proses" value={formatPercent(data.dalam_proses.persen)} sub={`${formatNumber(data.dalam_proses.jumlah)} bidang`} />
          <StatCard icon={ListChecks} color="green" label="Selesai" value={formatPercent(data.selesai.persen)} sub={`${formatNumber(data.selesai.jumlah)} bidang`} />
          <StatCard icon={CircleDashed} color="slate" label="Belum Dikerjakan" value={formatPercent(data.belum_dikerjakan.persen)} sub={`${formatNumber(data.belum_dikerjakan.jumlah)} bidang`} />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="card p-4">
            <h2 className="font-semibold text-slate-800 text-sm mb-3">Progres per Status</h2>
            <div className="flex items-center gap-6">
              <div className="relative w-36 h-36 shrink-0">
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
              <ul className="flex-1 space-y-1.5 text-xs">
                {data.progres_per_status.map((d) => (
                  <li key={d.status} className="flex justify-between items-center">
                    <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full" style={{ backgroundColor: STATUS_COLORS[d.status] }} />{d.status}</span>
                    <span className="text-slate-500">{formatNumber(d.jumlah)} ({formatPercent(d.persen, 1)})</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="card p-4 overflow-x-auto">
            <h2 className="font-semibold text-slate-800 text-sm mb-3">Progres per Kecamatan</h2>
            <table className="w-full text-xs">
              <thead>
                <tr className="text-slate-400 text-left border-b border-slate-100">
                  <th className="py-1.5 font-medium">Kecamatan</th>
                  <th className="py-1.5 font-medium text-right">Selesai (%)</th>
                  <th className="py-1.5 font-medium text-right">Sisa</th>
                </tr>
              </thead>
              <tbody>
                {data.progres_per_kecamatan.map((k) => (
                  <tr key={k.nama} className="border-b border-slate-50 last:border-0">
                    <td className="py-2 text-slate-700 font-medium">{k.nama}</td>
                    <td className="py-2 text-right font-semibold text-emerald-600">{formatPercent(k.progres_persen, 1)}</td>
                    <td className="py-2 text-right text-slate-500">{formatNumber(k.sisa)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <a href="#" className="inline-block mt-3 text-xs text-blue-600 font-medium hover:underline">Lihat semua kecamatan &rarr;</a>
          </div>
        </div>

        <div className="card p-4 overflow-x-auto">
          <h2 className="font-semibold text-slate-800 text-sm mb-3">Kinerja Petugas</h2>
          <table className="w-full text-xs whitespace-nowrap">
            <thead>
              <tr className="text-slate-400 text-left border-b border-slate-100">
                <th className="py-1.5 font-medium">Petugas</th>
                <th className="py-1.5 font-medium text-right">Tugas</th>
                <th className="py-1.5 font-medium text-right">Selesai</th>
                <th className="py-1.5 font-medium text-right">Dalam Proses</th>
                <th className="py-1.5 font-medium text-right">Belum Dikerjakan</th>
                <th className="py-1.5 font-medium text-right">Produktivitas</th>
              </tr>
            </thead>
            <tbody>
              {data.kinerja_petugas.map((p) => (
                <tr key={p.nama} className="border-b border-slate-50 last:border-0">
                  <td className="py-2 text-slate-700 font-medium">{p.nama}</td>
                  <td className="py-2 text-right text-slate-500">{formatNumber(p.tugas)}</td>
                  <td className="py-2 text-right text-slate-500">{formatNumber(p.selesai)}</td>
                  <td className="py-2 text-right text-slate-500">{formatNumber(p.dalam_proses)}</td>
                  <td className="py-2 text-right text-slate-500">{formatNumber(p.belum_dikerjakan)}</td>
                  <td className="py-2 text-right font-semibold text-emerald-600">{formatPercent(p.produktivitas, 1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <a href="#" className="inline-block mt-3 text-xs text-blue-600 font-medium hover:underline">Lihat detail kinerja &rarr;</a>
        </div>
      </main>
    </>
  )
}

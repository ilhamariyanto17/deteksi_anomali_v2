import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from 'recharts'
import { formatNumber, formatPercent } from '../utils/format.js'

export default function AnomaliDonutChart({ data, total, labelTotal = 'Total Anomali' }) {
  return (
    <div className="flex flex-col sm:flex-row items-center gap-4">
      <div className="relative w-44 h-44 shrink-0">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={data}
              dataKey="jumlah"
              nameKey="nama"
              innerRadius="65%"
              outerRadius="100%"
              paddingAngle={2}
              stroke="none"
            >
              {data.map((d, i) => (
                <Cell key={i} fill={d.warna} />
              ))}
            </Pie>
            <Tooltip
              formatter={(value, name) => [formatNumber(value), name]}
              contentStyle={{ fontSize: 12, borderRadius: 8 }}
            />
          </PieChart>
        </ResponsiveContainer>
        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
          <span className="text-2xl font-bold text-slate-800">{formatNumber(total)}</span>
          <span className="text-[11px] text-slate-500">{labelTotal}</span>
        </div>
      </div>

      <ul className="flex-1 w-full space-y-1.5 text-sm">
        {data.map((d) => (
          <li key={d.kode} className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-2 min-w-0">
              <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: d.warna }} />
              <span className="truncate text-slate-700">{d.nama}</span>
            </span>
            <span className="text-slate-500 text-xs shrink-0">
              {formatNumber(d.jumlah)} ({formatPercent(d.persentase, 2)})
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}
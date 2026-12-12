import { LineChart, Line, XAxis, YAxis, Tooltip, Legend, ResponsiveContainer, CartesianGrid } from 'recharts'
import { formatNumber } from '../utils/format.js'

const LABEL_SERI = {
  bidang_sehat: 'Bidang Non-Anomali',
  bidang_anomali: 'Bidang Anomali',
}

export default function TrendAnomaliChart({ data }) {
  return (
    <ResponsiveContainer width="100%" height={200}>
      <LineChart data={data} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#EEF2F7" />
        <XAxis dataKey="bulan" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
        <YAxis tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
        <Tooltip
          formatter={(v, nama) => [formatNumber(v), LABEL_SERI[nama] ?? nama]}
          contentStyle={{ fontSize: 12, borderRadius: 8 }}
        />
        <Legend
          formatter={(nama) => LABEL_SERI[nama] ?? nama}
          wrapperStyle={{ fontSize: 11 }}
          iconType="circle"
          iconSize={8}
        />
        {/* Bidang Sehat — hijau */}
        <Line
          type="monotone"
          dataKey="bidang_sehat"
          name="bidang_sehat"
          stroke="#16A34A"
          strokeWidth={2.5}
          dot={{ r: 3, fill: '#16A34A' }}
        />
        {/* Bidang Anomali — merah */}
        <Line
          type="monotone"
          dataKey="bidang_anomali"
          name="bidang_anomali"
          stroke="#DC2626"
          strokeWidth={2.5}
          dot={{ r: 3, fill: '#DC2626' }}
        />
      </LineChart>
    </ResponsiveContainer>
  )
}
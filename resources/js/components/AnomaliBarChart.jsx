import { useMemo, useState } from 'react'
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Cell, ResponsiveContainer, Tooltip, LabelList } from 'recharts'
import { formatNumber, formatPercent } from '../utils/format.js'

/** Custom tick sumbu-Y: memotong nama kategori yang kepanjangan + tooltip via <title>, supaya label tidak tumpang tindih dgn bar. */
function CategoryTick({ x, y, payload }) {
  const label = String(payload.value ?? '')
  const dipotong = label.length > 16 ? `${label.slice(0, 15)}…` : label
  return (
    <text x={x} y={y} dy={4} textAnchor="end" fontSize={11} fill="#475569">
      <title>{label}</title>
      {dipotong}
    </text>
  )
}

export default function AnomaliBarChart({ data, total, selectedKode: selectedKodeProp, onSelectKode }) {
  const sorted = useMemo(() => [...data].sort((a, b) => b.jumlah - a.jumlah), [data])

  // Mode TERKONTROL (dipakai Dashboard beranda: pilihan kategori di sini ikut
  // menyaring peta lewat CQL_FILTER WMS, lihat pages/admin/Dashboard.jsx) kalau
  // parent mengirim `selectedKode`/`onSelectKode`. Kalau tidak (mis. dipakai di
  // LandingBeranda publik), komponen ini tetap jalan mandiri seperti sebelumnya
  // dengan state internal (default = kategori terbanyak), TANPA filter apa pun.
  const isControlled = selectedKodeProp !== undefined
  const [internalKode, setInternalKode] = useState(sorted[0]?.kode ?? null)
  const selectedKode = isControlled ? selectedKodeProp : internalKode

  function pilihKode(kode) {
    if (!isControlled) setInternalKode(kode)
    onSelectKode?.(kode || null)
  }

  const selected = sorted.find((d) => d.kode === selectedKode) ?? (isControlled ? null : sorted[0]) ?? null

  return (
    <div className="space-y-3">
      {/* Header: total + dropdown pilih salah satu dari 7 jenis anomali */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-baseline gap-1.5">
          <span className="text-2xl font-bold text-slate-800">{formatNumber(total)}</span>
          <span className="text-[11px] text-slate-500">Total Anomali</span>
        </div>
        <select
          value={selectedKode ?? ''}
          onChange={(e) => pilihKode(e.target.value)}
          className="text-xs border border-slate-300 rounded-lg px-2 py-1.5 bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/40 max-w-[180px]"
        >
          {isControlled && <option value="">Semua Kategori</option>}
          {sorted.map((d) => (
            <option key={d.kode} value={d.kode}>{d.nama}</option>
          ))}
        </select>
      </div>

      {isControlled && !selected && (
        <div className="flex items-center gap-2 rounded-lg px-3 py-2 border border-slate-200 bg-slate-50">
          <span className="text-xs text-slate-500">Menampilkan semua kategori anomali di peta. Pilih salah satu kategori (dropdown atau klik bar) untuk menyaring peta.</span>
        </div>
      )}

      {/* Detail kategori yang dipilih dari dropdown (atau diklik langsung di bar) */}
      {selected && (
        <div
          className="flex items-center justify-between gap-2 rounded-lg px-3 py-2 border"
          style={{ backgroundColor: `${selected.warna}14`, borderColor: `${selected.warna}40` }}
        >
          <span className="flex items-center gap-2 min-w-0 text-xs">
            <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: selected.warna }} />
            <span className="truncate text-slate-700 font-medium">{selected.nama}</span>
          </span>
          <span className="text-right shrink-0">
            <span className="text-sm font-bold" style={{ color: selected.warna }}>{formatPercent(selected.persentase, 2)}</span>
            <span className="text-[11px] text-slate-500 ml-1">({formatNumber(selected.jumlah)} bidang)</span>
          </span>
        </div>
      )}

      <div className="h-64 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={sorted}
            layout="vertical"
            margin={{ top: 4, right: 36, bottom: 4, left: 4 }}
            barCategoryGap="28%"
          >
            <CartesianGrid horizontal={false} stroke="#F1F5F9" />
            <XAxis type="number" hide />
            <YAxis
              type="category"
              dataKey="nama"
              width={92}
              tick={<CategoryTick />}
              tickLine={false}
              axisLine={false}
            />
            <Tooltip
              formatter={(value, _name, item) => [
                `${formatNumber(value)} bidang (${formatPercent(item.payload.persentase, 2)})`,
                'Jumlah',
              ]}
              labelStyle={{ fontSize: 12, fontWeight: 600 }}
              contentStyle={{ fontSize: 12, borderRadius: 8 }}
            />
            <Bar
              dataKey="jumlah"
              radius={[0, 4, 4, 0]}
              maxBarSize={18}
              onClick={(d) => pilihKode(d.kode)}
              cursor="pointer"
            >
              {sorted.map((d) => (
                <Cell
                  key={d.kode}
                  fill={d.warna}
                  fillOpacity={!selectedKode ? 1 : (d.kode === selectedKode ? 1 : 0.45)}
                  stroke={d.kode === selectedKode ? d.warna : 'transparent'}
                  strokeWidth={2}
                />
              ))}
              <LabelList
                dataKey="persentase"
                position="right"
                formatter={(value) => formatPercent(value, 1)}
                style={{ fontSize: 10, fill: '#64748B' }}
              />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  )
}
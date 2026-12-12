import { useEffect, useState } from 'react'
import { Download } from 'lucide-react'
import { MapContainer, TileLayer } from 'react-leaflet'
import { BarChart, Bar, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts'
import { apiGet } from '../api/client.js'
import HeatmapLayer from '../components/HeatmapLayer.jsx'
import { formatNumber } from '../utils/format.js'

const TABS = ['Heatmap Anomali', 'Korelasi', 'Klaster Wilayah', 'Prediksi Anomali', 'Analisis Temporal']

export default function Analitik() {
  const [tab, setTab] = useState('Heatmap Anomali')
  const [heatmap, setHeatmap] = useState(null)
  const [korelasi, setKorelasi] = useState(null)
  const [klaster, setKlaster] = useState(null)
  const [prediksi, setPrediksi] = useState(null)
  const [temporal, setTemporal] = useState(null)

  useEffect(() => {
    apiGet('/analitik/heatmap').then(setHeatmap)
    apiGet('/analitik/korelasi').then(setKorelasi)
    apiGet('/analitik/klaster').then(setKlaster)
    apiGet('/analitik/prediksi').then(setPrediksi)
    apiGet('/analitik/temporal').then(setTemporal)
  }, [])

  return (
    <main className="flex-1 p-4 sm:p-6 space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div>
          <h1 className="text-lg font-bold text-slate-900">Analitik</h1>
          <p className="text-xs text-slate-500">Analisis spasial dan temporal terhadap pola anomali bidang tanah</p>
        </div>
        <button className="flex items-center gap-1.5 text-xs border border-slate-300 rounded-lg px-3 py-2 text-slate-600 hover:bg-slate-50">
          <Download size={14} /> Unduh Analisis (PDF)
        </button>
      </div>

      <div className="flex gap-1 border-b border-slate-200 overflow-x-auto">
        {TABS.map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`px-3 py-2 text-sm font-medium whitespace-nowrap border-b-2 -mb-px ${
              tab === t ? 'border-blue-600 text-blue-600' : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      {tab === 'Heatmap Anomali' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 card p-4">
            <h2 className="font-semibold text-slate-800 text-sm mb-3">Kepadatan Anomali (Heatmap)</h2>
            <div className="h-[420px] rounded-xl overflow-hidden border border-slate-200">
              <MapContainer center={[-7.7326, 110.365]} zoom={12} className="h-full w-full" scrollWheelZoom>
                <TileLayer attribution='&copy; Esri' url="/tiles/esri/{z}/{x}/{y}" />
                {heatmap && <HeatmapLayer points={heatmap.points} />}
              </MapContainer>
            </div>
          </div>
          <div className="card p-4">
            <h2 className="font-semibold text-slate-800 text-sm mb-3">Insight</h2>
            <ul className="space-y-2.5">
              {heatmap?.insight.map((t, i) => (
                <li key={i} className="text-xs text-slate-600 leading-relaxed flex gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-blue-500 mt-1.5 shrink-0" />
                  {t}
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {tab === 'Korelasi' && (
        <div className="card p-4">
          <h2 className="font-semibold text-slate-800 text-sm mb-3">Korelasi Kepadatan Bidang vs Tingkat Anomali</h2>
          <ResponsiveContainer width="100%" height={340}>
            <BarChart data={korelasi?.data || []}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#EEF2F7" />
              <XAxis dataKey="kecamatan" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip formatter={(v) => formatNumber(v)} />
              <Bar dataKey="total_anomali" fill="#DC2626" radius={[4, 4, 0, 0]} name="Total Anomali" />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}

      {tab === 'Klaster Wilayah' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {klaster?.klaster.map((k) => (
            <div key={k.nama} className="card p-4">
              <h3 className="font-semibold text-slate-800 text-sm">{k.nama}</h3>
              <p className="text-xs text-slate-500 mt-1">Dominan: <span className="font-medium text-slate-700">{k.dominan}</span></p>
              <div className="flex flex-wrap gap-1.5 mt-2">
                {k.kecamatan.map((n) => (
                  <span key={n} className="text-[11px] bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full">{n}</span>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'Prediksi Anomali' && (
        <div className="card p-4">
          <h2 className="font-semibold text-slate-800 text-sm mb-3">Proyeksi Anomali 6 Bulan ke Depan</h2>
          <ResponsiveContainer width="100%" height={320}>
            <LineChart data={prediksi?.proyeksi || []}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#EEF2F7" />
              <XAxis dataKey="bulan" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => `${v / 1000}K`} />
              <Tooltip formatter={(v) => formatNumber(v)} />
              <Line type="monotone" dataKey="perkiraan" stroke="#7C3AED" strokeWidth={2.5} dot={{ r: 3 }} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}

      {tab === 'Analisis Temporal' && (
        <div className="card p-4">
          <h2 className="font-semibold text-slate-800 text-sm mb-3">Pola Temporal Deteksi Anomali</h2>
          <ResponsiveContainer width="100%" height={320}>
            <BarChart data={temporal?.data || []}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#EEF2F7" />
              <XAxis dataKey="bulan" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => `${v / 1000}K`} />
              <Tooltip formatter={(v) => formatNumber(v)} />
              <Bar dataKey="jumlah" fill="#2563EB" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </main>
  )
}

import { useEffect, useState } from 'react'
import { Download } from 'lucide-react'
import { MapContainer, TileLayer } from 'react-leaflet'
import { BarChart, Bar, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts'
import { apiGet } from '../../api/client.js'
import HeatmapLayer from '../../components/HeatmapLayer.jsx'
import { formatNumber } from '../../utils/format.js'

const TABS = ['Heatmap Anomali', 'Korelasi', 'Klaster Wilayah', 'Prediksi Anomali', 'Analisis Temporal']

export default function Analitik() {
  const [tab, setTab] = useState('Heatmap Anomali')
  const [heatmap, setHeatmap] = useState(null)
  const [korelasi, setKorelasi] = useState(null)
  const [klaster, setKlaster] = useState(null)
  const [prediksi, setPrediksi] = useState(null)
  const [temporal, setTemporal] = useState(null)
  const [jenisList, setJenisList] = useState([])
  const [paramJenis, setParamJenis] = useState('')
  const [paramPeriode, setParamPeriode] = useState('2024')
  const [paramTampilan, setParamTampilan] = useState('heatmap')
  const [paramLevel, setParamLevel] = useState('kecamatan')

  useEffect(() => {
    apiGet('/analitik/heatmap').then(setHeatmap)
    apiGet('/analitik/korelasi').then(setKorelasi)
    apiGet('/analitik/klaster').then(setKlaster)
    apiGet('/analitik/prediksi').then(setPrediksi)
    apiGet('/analitik/temporal').then(setTemporal)
    apiGet('/pengaturan/jenis-anomali').then(setJenisList)
  }, [])

  return (
    <main className="flex-1 p-4 sm:p-6 space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Analitik</h1>
          <p className="text-xs text-slate-500">Analisis spasial dan temporal terhadap pola anomali bidang tanah</p>
        </div>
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
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
          {/* Pilih parameter */}
          <div className="card p-4 space-y-4 h-fit">
            <h2 className="font-semibold text-slate-800 text-sm">Pilih Parameter</h2>
            <div>
              <label className="text-xs font-medium text-slate-600 mb-1 block">Jenis Anomali</label>
              <select value={paramJenis} onChange={(e) => setParamJenis(e.target.value)} className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2">
                <option value="">Semua</option>
                {jenisList.map((j) => <option key={j.id} value={j.id}>{j.nama}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600 mb-1 block">Periode</label>
              <select value={paramPeriode} onChange={(e) => setParamPeriode(e.target.value)} className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2">
                <option value="2024">2024</option>
                <option value="2023">2023</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600 mb-1.5 block">Tampilan</label>
              <div className="space-y-1.5">
                <label className="flex items-center gap-2 text-sm text-slate-600">
                  <input type="radio" checked={paramTampilan === 'heatmap'} onChange={() => setParamTampilan('heatmap')} /> Kepadatan (Heatmap)
                </label>
                <label className="flex items-center gap-2 text-sm text-slate-600">
                  <input type="radio" checked={paramTampilan === 'choropleth'} onChange={() => setParamTampilan('choropleth')} /> Jumlah (Choropleth)
                </label>
              </div>
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600 mb-1 block">Detail Level</label>
              <select value={paramLevel} onChange={(e) => setParamLevel(e.target.value)} className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2">
                <option value="kecamatan">Kecamatan</option>
                <option value="desa">Desa/Kelurahan</option>
              </select>
            </div>
            <button className="w-full bg-blue-600 text-white text-sm font-medium py-2 rounded-lg hover:bg-blue-700">Terapkan</button>
          </div>

          {/* Peta heatmap */}
          <div className="lg:col-span-2 card p-4">
            <h2 className="font-semibold text-slate-800 text-sm mb-3">Kepadatan Anomali (Heatmap)</h2>
            <div className="relative h-[420px] rounded-xl overflow-hidden border border-slate-200">
              <MapContainer center={[-7.7326, 110.365]} zoom={12} className="h-full w-full" scrollWheelZoom>
                <TileLayer attribution='&copy; Esri' url="/tiles/esri/{z}/{x}/{y}" />
                {heatmap && <HeatmapLayer points={heatmap.points} />}
              </MapContainer>
              <div className="absolute bottom-3 right-3 z-[400] bg-white/95 rounded-lg border border-slate-200 shadow-card p-2.5">
                <p className="text-[10px] font-semibold text-slate-500 mb-1.5">Kepadatan Anomali</p>
                <div className="w-24 h-2.5 rounded-full" style={{ background: 'linear-gradient(to right, #2563EB, #16A34A, #F59E0B, #EA580C, #DC2626)' }} />
                <div className="flex justify-between text-[9px] text-slate-400 mt-1">
                  <span>Rendah</span>
                  <span>Tinggi</span>
                </div>
              </div>
            </div>
          </div>

          {/* Insight + unduh */}
          <div className="card p-4 flex flex-col">
            <h2 className="font-semibold text-slate-800 text-sm mb-3">Insight</h2>
            <ul className="space-y-2.5 flex-1">
              {heatmap?.insight.map((t, i) => (
                <li key={i} className="text-xs text-slate-600 leading-relaxed flex gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-blue-500 mt-1.5 shrink-0" />
                  {t}
                </li>
              ))}
            </ul>
            <button className="w-full flex items-center justify-center gap-1.5 text-xs border border-slate-300 rounded-lg px-3 py-2 text-slate-600 hover:bg-slate-50 mt-4">
              <Download size={14} /> Unduh Analisis (PDF)
            </button>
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

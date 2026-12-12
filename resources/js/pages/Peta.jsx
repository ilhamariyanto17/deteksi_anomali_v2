import { useEffect, useState } from 'react'
import { Search, Layers, Plus, Minus, Locate, Maximize2, ChevronDown, ChevronUp } from 'lucide-react'
import MapView from '../components/MapView.jsx'
import { apiGet } from '../api/client.js'
import { formatArea } from '../utils/format.js'
import { TingkatBadge } from '../components/Badge.jsx'

export default function Peta() {
  const [geojson, setGeojson] = useState(null)
  const [layers, setLayers] = useState(null)
  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState(null)
  const [activeLayers, setActiveLayers] = useState({})
  // Baris "Anomali" pada Legenda Prioritas — sama pola dgn pages/admin/Peta.jsx.
  const [legendAnomaliOpen, setLegendAnomaliOpen] = useState(false)

  useEffect(() => {
    apiGet('/peta/layers').then((data) => {
      setLayers(data)
      const init = {}
      data.layer_dasar.forEach((l) => { init[l.key] = l.default })
      setActiveLayers(init)
    })
  }, [])

  useEffect(() => {
    apiGet('/peta/bidang', { limit: 250, search: search || undefined }).then(setGeojson)
  }, [search])

  return (
    <main className="flex-1 flex flex-col lg:flex-row gap-4 p-4 sm:p-6 h-screen overflow-hidden">
      {/* Left panel: layers */}
      <aside className="w-full lg:w-72 shrink-0 space-y-4 overflow-y-auto">
        <div className="card p-4">
          <div className="relative mb-3">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari NIB / Nama Pemilik / Alamat"
              className="w-full text-sm border border-slate-300 rounded-lg pl-9 pr-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
            />
          </div>

          <h2 className="font-semibold text-slate-800 text-sm mb-2 flex items-center gap-2">
            <Layers size={15} /> Layer Dasar
          </h2>
          <ul className="space-y-2">
            {layers?.layer_dasar.map((l) => (
              <li key={l.key} className="flex items-center gap-2 text-sm text-slate-600">
                <input
                  type="checkbox"
                  checked={!!activeLayers[l.key]}
                  onChange={() => setActiveLayers((s) => ({ ...s, [l.key]: !s[l.key] }))}
                  className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
                {l.label}
              </li>
            ))}
          </ul>
        </div>

        <div className="card p-4">
          <h2 className="font-semibold text-slate-800 text-sm mb-2">Legenda</h2>
          {/* Disederhanakan jadi 2 status (Tidak Anomali & Anomali), sesuai
              warna asli yang digambar di peta — lihat catatan yang sama di
              pages/admin/Peta.jsx & PetaController::layers(). */}
          <ul className="space-y-2">
            {layers?.legend.map((l) => (
              <li key={l.key}>
                {l.key === 'anomali' ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setLegendAnomaliOpen((s) => !s)}
                      className="w-full flex items-center gap-2 text-xs text-slate-600 hover:text-slate-800"
                    >
                      <span className="w-3 h-3 rounded-sm shrink-0" style={{ backgroundColor: l.warna }} />
                      <span className="flex-1 text-left">{l.label}</span>
                      {legendAnomaliOpen ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                    </button>
                    {legendAnomaliOpen && (
                      <ul className="mt-1 ml-5 space-y-1 border-l border-slate-100 pl-2">
                        {(layers?.jenis_anomali ?? []).map((j) => (
                          <li key={j.kode} className="text-[11px] text-slate-500">{j.label}</li>
                        ))}
                      </ul>
                    )}
                  </>
                ) : (
                  <div className="flex items-center gap-2 text-xs text-slate-600">
                    <span className="w-3 h-3 rounded-sm shrink-0" style={{ backgroundColor: l.warna }} />
                    {l.label}
                  </div>
                )}
              </li>
            ))}
          </ul>
        </div>
      </aside>

      {/* Map */}
      <div className="flex-1 relative min-h-[420px]">
        <MapView geojson={geojson} height="100%" onFeatureClick={setSelected} />
        <div className="absolute top-3 right-3 flex flex-col gap-1 bg-white rounded-lg shadow-card border border-slate-200 p-1 z-[400]">
          <button className="w-8 h-8 flex items-center justify-center hover:bg-slate-50 rounded"><Plus size={16} /></button>
          <button className="w-8 h-8 flex items-center justify-center hover:bg-slate-50 rounded"><Minus size={16} /></button>
          <button className="w-8 h-8 flex items-center justify-center hover:bg-slate-50 rounded"><Locate size={16} /></button>
          <button className="w-8 h-8 flex items-center justify-center hover:bg-slate-50 rounded"><Maximize2 size={16} /></button>
        </div>
      </div>

      {/* Right panel: detail */}
      {selected && (
        <aside className="w-full lg:w-80 shrink-0 card p-4 overflow-y-auto">
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-semibold text-slate-800 text-sm">Detail Bidang Terpilih</h2>
            <button onClick={() => setSelected(null)} className="text-slate-400 hover:text-slate-600 text-xs">Tutup</button>
          </div>
          {selected.status_anomali === 'anomali' && (
            <span className="inline-block mb-3 px-2 py-0.5 rounded-full text-xs font-semibold bg-red-100 text-red-600">STATUS ANOMALI</span>
          )}
          <dl className="space-y-2 text-xs">
            {[
              ['NIB', selected.nib],
              ['Desa / Kelurahan', selected.desa_kelurahan],
              ['Kecamatan', selected.kecamatan],
              ['Luas Geometri', formatArea(selected.luas_geometri)],
              ['Pemilik', selected.pemilik],
              ['Diperiksa Oleh', selected.diperiksa_oleh || '-'],
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between gap-2">
                <dt className="text-slate-400">{k}</dt>
                <dd className="text-slate-700 font-medium text-right">{v}</dd>
              </div>
            ))}
            <div className="flex justify-between gap-2 items-center">
              <dt className="text-slate-400">Tingkat Keparahan</dt>
              <dd><TingkatBadge tingkat={selected.tingkat_keparahan} /></dd>
            </div>
          </dl>
        </aside>
      )}
    </main>
  )
}

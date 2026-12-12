import { useEffect, useState } from 'react'
import { Search, ChevronDown, Download } from 'lucide-react'
import { apiGet } from '../../api/client.js'
import { formatNumber, formatArea } from '../../utils/format.js'
import { TingkatBadge, StatusBadge } from '../../components/Badge.jsx'
import MapView from '../../components/MapView.jsx'

export default function Anomali() {
  const [jenisList, setJenisList] = useState([])
  const [kecamatanList, setKecamatanList] = useState([])
  const [filters, setFilters] = useState({ jenis_anomali_id: '', tingkat: [], kecamatan_id: '', desa: '', luas_min: '', luas_max: '', search: '' })
  const [showFilterLanjutan, setShowFilterLanjutan] = useState(false)
  const [stats, setStats] = useState({ total: 0, tinggi: 0, sedang: 0, rendah: 0 })
  const [rows, setRows] = useState([])
  const [meta, setMeta] = useState({ current_page: 1, last_page: 1, total: 0, per_page: 25 })
  const [page, setPage] = useState(1)
  const [selected, setSelected] = useState(null)
  const [previewGeojson, setPreviewGeojson] = useState(null)

  useEffect(() => {
    apiGet('/wilayah').then((w) => setKecamatanList(w.kecamatan))
    apiGet('/pengaturan/jenis-anomali').then(setJenisList)
  }, [])

  useEffect(() => {
    apiGet('/anomali/stats', filters).then(setStats)
  }, [filters.jenis_anomali_id, filters.kecamatan_id])

  useEffect(() => {
    apiGet('/anomali', { ...filters, page, per_page: 25 }).then((res) => {
      setRows(res.data)
      setMeta(res.meta)
    })
  }, [filters, page])

  useEffect(() => {
    apiGet('/peta/bidang', {
      status: 'anomali',
      kecamatan_id: filters.kecamatan_id || undefined,
      jenis_anomali_id: filters.jenis_anomali_id || undefined,
      tingkat: filters.tingkat.length > 0 ? filters.tingkat : undefined,
      limit: 120,
    }).then(setPreviewGeojson)
  }, [filters.kecamatan_id, filters.jenis_anomali_id, filters.tingkat])

  const toggleTingkat = (t) => {
    setFilters((f) => ({
      ...f,
      tingkat: f.tingkat.includes(t) ? f.tingkat.filter((x) => x !== t) : [...f.tingkat, t],
    }))
    setPage(1)
  }

  const openDetail = async (row) => {
    const detail = await apiGet(`/anomali/${row.nib}`)
    setSelected(detail)
  }

  const terapkan = () => setPage(1)
  const reset = () => { setFilters({ jenis_anomali_id: '', tingkat: [], kecamatan_id: '', desa: '', luas_min: '', luas_max: '', search: '' }); setPage(1) }

  return (
    <main className="flex-1 p-4 sm:p-6 space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-bold text-slate-800 text-2xl">Anomali (Explorer)</h1>
        <div className="flex items-center gap-2 flex-wrap">
          <div className="relative">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              value={filters.search}
              onChange={(e) => { setFilters((f) => ({ ...f, search: e.target.value })); setPage(1) }}
              placeholder="Cari NIB / Lokasi"
              className="text-sm border border-slate-300 rounded-lg pl-9 pr-3 py-2 w-52 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
            />
          </div>
          <select className="text-sm border border-slate-300 rounded-lg px-3 py-2 text-slate-600">
            <option>Kab. Sleman</option>
          </select>
          <select className="text-sm border border-slate-300 rounded-lg px-3 py-2 text-slate-600">
            <option>2024</option>
            <option>2023</option>
          </select>
          <button
            onClick={() => setShowFilterLanjutan((s) => !s)}
            className={`flex items-center gap-1.5 text-sm border rounded-lg px-3 py-2 ${showFilterLanjutan ? 'bg-blue-600 text-white border-blue-600' : 'border-slate-300 text-slate-600 hover:bg-slate-50'}`}
          >
            Filter Lanjutan <ChevronDown size={14} />
          </button>
        </div>
      </div>

      {/* Stat cards */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {[
          ['Total', stats.total, 'text-slate-800'],
          ['Tinggi', stats.tinggi, 'text-red-600'],
          ['Sedang', stats.sedang, 'text-amber-600'],
          ['Rendah', stats.rendah, 'text-yellow-600'],
          ['Belum Diperiksa', rows.filter((r) => r.status_pemeriksaan === 'belum_diperiksa').length, 'text-slate-500'],
        ].map(([label, value, color]) => (
          <div key={label} className="card p-3 text-center">
            <p className="text-[11px] text-slate-400">{label}</p>
            <p className={`text-lg font-bold ${color}`}>{formatNumber(value)}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
        {/* Filter panel */}
        <div className="card p-4 space-y-4 lg:col-span-1 h-fit">
          <h2 className="font-semibold text-slate-800 text-sm">Filter Anomali</h2>

          <div>
            <label className="text-xs font-medium text-slate-600 mb-1 block">Jenis Anomali</label>
            <select
              value={filters.jenis_anomali_id}
              onChange={(e) => { setFilters((f) => ({ ...f, jenis_anomali_id: e.target.value })); setPage(1) }}
              className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2"
            >
              <option value="">Semua Jenis</option>
              {jenisList.map((j) => (
                <option key={j.id} value={j.id}>{j.nama}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-xs font-medium text-slate-600 mb-1.5 block">Tingkat Keparahan</label>
            <div className="space-y-1.5">
              {['tinggi', 'sedang', 'rendah'].map((t) => (
                <label key={t} className="flex items-center gap-2 text-sm text-slate-600 capitalize">
                  <input type="checkbox" checked={filters.tingkat.includes(t)} onChange={() => toggleTingkat(t)} className="rounded border-slate-300 text-blue-600" />
                  {t}
                </label>
              ))}
              <label className="flex items-center gap-2 text-sm text-slate-600">
                <input type="checkbox" className="rounded border-slate-300 text-blue-600" /> Belum Diperiksa
              </label>
            </div>
          </div>

          <div>
            <label className="text-xs font-medium text-slate-600 mb-1 block">Kecamatan</label>
            <select
              value={filters.kecamatan_id}
              onChange={(e) => { setFilters((f) => ({ ...f, kecamatan_id: e.target.value })); setPage(1) }}
              className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2"
            >
              <option value="">Semua</option>
              {kecamatanList.map((k) => (
                <option key={k.id} value={k.id}>{k.nama}</option>
              ))}
            </select>
          </div>

          {showFilterLanjutan && (
            <>
              <div>
                <label className="text-xs font-medium text-slate-600 mb-1 block">Desa / Kelurahan</label>
                <select
                  value={filters.desa}
                  onChange={(e) => setFilters((f) => ({ ...f, desa: e.target.value }))}
                  className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2"
                >
                  <option value="">Semua</option>
                </select>
              </div>

              <div>
                <label className="text-xs font-medium text-slate-600 mb-1 block">Luas (m&sup2;)</label>
                <div className="flex items-center gap-2">
                  <input
                    value={filters.luas_min}
                    onChange={(e) => setFilters((f) => ({ ...f, luas_min: e.target.value }))}
                    placeholder="Min"
                    className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2"
                  />
                  <span className="text-slate-400">-</span>
                  <input
                    value={filters.luas_max}
                    onChange={(e) => setFilters((f) => ({ ...f, luas_max: e.target.value }))}
                    placeholder="Max"
                    className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2"
                  />
                </div>
              </div>
            </>
          )}

          <div className="flex gap-2 pt-1">
            <button onClick={terapkan} className="flex-1 bg-blue-600 text-white text-sm font-medium py-2 rounded-lg hover:bg-blue-700">Terapkan</button>
            <button onClick={reset} className="flex-1 border border-slate-300 text-slate-600 text-sm font-medium py-2 rounded-lg hover:bg-slate-50">Reset</button>
          </div>
        </div>

        {/* Map preview */}
        <div className="lg:col-span-2 card p-4">
          <h2 className="font-semibold text-slate-800 text-sm mb-3">Peta Sebaran Anomali</h2>
          <MapView geojson={previewGeojson} height="380px" onFeatureClick={(p) => openDetail({ nib: p.nib })} />
        </div>

        {/* Detail panel */}
        <div className="lg:col-span-1 card p-4">
          <h2 className="font-semibold text-slate-800 text-sm mb-3">Detail Anomali</h2>
          {!selected && <p className="text-xs text-slate-400">Klik salah satu bidang pada peta, atau baris pada tabel, untuk melihat detail.</p>}
          {selected && (
            <div className="space-y-3">
              <dl className="text-xs space-y-1.5">
                <div className="flex justify-between"><dt className="text-slate-400">NIB</dt><dd className="font-medium text-slate-700">{selected.nib}</dd></div>
                <div className="flex justify-between"><dt className="text-slate-400">Jenis</dt><dd className="font-medium text-slate-700">{selected.jenis_anomali}</dd></div>
                <div className="flex justify-between items-center"><dt className="text-slate-400">Tingkat Keparahan</dt><dd><TingkatBadge tingkat={selected.tingkat_keparahan} /></dd></div>
                <div className="flex justify-between"><dt className="text-slate-400">Luas SU</dt><dd className="text-slate-700">{formatArea(selected.luas_su)}</dd></div>
                <div className="flex justify-between"><dt className="text-slate-400">Luas Geometri</dt><dd className="text-slate-700">{formatArea(selected.luas_geometri)}</dd></div>
                <div className="flex justify-between"><dt className="text-slate-400">Bidang Tetangga</dt><dd className="text-slate-700">{selected.bidang_tanggetangga} Bidang</dd></div>
                <div className="flex justify-between"><dt className="text-slate-400">Kecamatan</dt><dd className="text-slate-700">{selected.kecamatan}</dd></div>
                <div className="flex justify-between"><dt className="text-slate-400">Desa/Kelurahan</dt><dd className="text-slate-700">{selected.desa_kelurahan}</dd></div>
              </dl>
              <div className="bg-blue-50 text-blue-700 text-xs rounded-lg p-2.5 leading-relaxed">
                <b>Rekomendasi:</b> {selected.rekomendasi}
              </div>
              <a href={`/admin/pemeriksaan/${selected.nib}`} className="block text-center bg-blue-600 text-white text-xs font-medium rounded-lg py-2 hover:bg-blue-700">
                Lakukan Penyesuaian Batas Bidang
              </a>
            </div>
          )}
        </div>
      </div>

      {/* Daftar anomali table (full width) */}
      <div className="card p-4 overflow-x-auto">
        <div className="flex items-center justify-between mb-3">
          <h2 className="font-semibold text-slate-800 text-sm">Daftar Anomali ({formatNumber(meta.total)})</h2>
          <button className="flex items-center gap-1.5 text-xs border border-slate-300 rounded-lg px-3 py-1.5 text-slate-600 hover:bg-slate-50">
            <Download size={13} /> Export Excel
          </button>
        </div>
        <table className="w-full text-xs whitespace-nowrap">
          <thead>
            <tr className="text-slate-400 text-left border-b border-slate-100">
              <th className="py-2 pr-2 font-medium">No</th>
              <th className="py-2 pr-2 font-medium">NIB</th>
              <th className="py-2 pr-2 font-medium">Jenis Anomali</th>
              <th className="py-2 pr-2 font-medium">Tingkat</th>
              <th className="py-2 pr-2 font-medium text-right">Luas Overlap</th>
              <th className="py-2 pr-2 font-medium">Lokasi</th>
              <th className="py-2 pr-2 font-medium">Status</th>
              <th className="py-2 font-medium">Aksi</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.id} className="border-b border-slate-50 last:border-0 hover:bg-slate-50">
                <td className="py-2 pr-2 text-slate-400">{(meta.current_page - 1) * meta.per_page + i + 1}</td>
                <td className="py-2 pr-2 font-medium text-slate-700">{r.nib}</td>
                <td className="py-2 pr-2 text-slate-600">{r.jenis_anomali}</td>
                <td className="py-2 pr-2"><TingkatBadge tingkat={r.tingkat_keparahan} /></td>
                <td className="py-2 pr-2 text-right text-slate-500">{r.luas_overlap ? formatArea(r.luas_overlap) : '-'}</td>
                <td className="py-2 pr-2 text-slate-600">{r.desa_kelurahan}, {r.kecamatan}</td>
                <td className="py-2 pr-2"><StatusBadge status={r.status} /></td>
                <td className="py-2">
                  <button onClick={() => openDetail(r)} className="text-blue-600 font-medium hover:underline">Detail</button>
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr><td colSpan={8} className="py-6 text-center text-slate-400">Tidak ada data yang cocok dengan filter.</td></tr>
            )}
          </tbody>
        </table>

        <div className="flex items-center justify-between mt-3 text-xs text-slate-500">
          <span>Menampilkan {(meta.current_page - 1) * meta.per_page + 1}-{Math.min(meta.current_page * meta.per_page, meta.total)} dari {formatNumber(meta.total)} data</span>
          <div className="flex gap-1">
            <button disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="px-2.5 py-1 border border-slate-300 rounded disabled:opacity-40">Sebelumnya</button>
            <button disabled={page >= meta.last_page} onClick={() => setPage((p) => p + 1)} className="px-2.5 py-1 border border-slate-300 rounded disabled:opacity-40">Berikutnya</button>
          </div>
        </div>
      </div>
    </main>
  )
}

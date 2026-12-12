import { useEffect, useMemo, useState } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import { ArrowLeft, Building2, MapPin, Filter } from 'lucide-react'
import { apiGet } from '../../api/client.js'
import { formatNumber, formatArea } from '../../utils/format.js'
import { TingkatBadge } from '../../components/Badge.jsx'
import MapView from '../../components/MapView.jsx'

export default function KantorDetailPublic() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [data, setData] = useState(null)
  const [selected, setSelected] = useState(null)
  const [jenisFilter, setJenisFilter] = useState('')
  const [tingkatFilter, setTingkatFilter] = useState([])

  useEffect(() => {
    apiGet(`/publik/kantor/${id}`).then(setData)
    setSelected(null)
    setJenisFilter('')
    setTingkatFilter([])
  }, [id])

  const jenisOptions = useMemo(() => {
    if (!data) return []
    return [...new Set(data.bidang.filter((b) => b.jenis_anomali).map((b) => b.jenis_anomali))]
  }, [data])

  const filteredBidang = useMemo(() => {
    if (!data) return []
    return data.bidang.filter((b) => {
      if (jenisFilter && b.jenis_anomali !== jenisFilter) return false
      if (tingkatFilter.length > 0 && !tingkatFilter.includes(b.tingkat_keparahan)) return false
      return true
    })
  }, [data, jenisFilter, tingkatFilter])

  if (!data) {
    return <div className="max-w-7xl mx-auto px-4 sm:px-6 py-16 text-center text-sm text-slate-400">Memuat data kantor...</div>
  }

  const { kantor, ringkasan } = data

  const toggleTingkat = (t) => {
    setTingkatFilter((s) => (s.includes(t) ? s.filter((x) => x !== t) : [...s, t]))
  }

  const geojson = {
    type: 'FeatureCollection',
    features: filteredBidang.map((b) => ({ type: 'Feature', geometry: b.geometry, properties: { ...b } })),
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
      <button onClick={() => navigate('/peta-anomali')} className="flex items-center gap-1.5 text-sm text-slate-500 hover:text-blue-600 mb-4">
        <ArrowLeft size={15} /> Kembali ke peta Indonesia
      </button>

      <div className="flex flex-wrap items-start justify-between gap-4 mb-5">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900 flex items-center gap-2">
            <Building2 size={20} className="text-blue-600" /> {kantor.nama}
          </h1>
          <p className="text-sm text-slate-500 flex items-center gap-1.5 mt-1">
            <MapPin size={14} /> {kantor.kabupaten_kota}, {kantor.provinsi?.nama}
          </p>
        </div>
        <div className="flex gap-3">
          <div className="card px-4 py-2.5 text-center">
            <p className="text-[11px] text-slate-400">Total Bidang</p>
            <p className="text-lg font-bold text-slate-800">{formatNumber(kantor.total_bidang)}</p>
          </div>
          <div className="card px-4 py-2.5 text-center">
            <p className="text-[11px] text-slate-400">Total Anomali</p>
            <p className="text-lg font-bold text-red-600">{formatNumber(kantor.total_anomali)}</p>
          </div>
          <div className="card px-4 py-2.5 text-center">
            <p className="text-[11px] text-slate-400">% Anomali</p>
            <p className="text-lg font-bold text-amber-600">{kantor.persentase_anomali}%</p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 card p-4">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
            <h2 className="font-semibold text-slate-800 text-sm">
              Sampel Sebaran Bidang Tanah ({filteredBidang.length} dari {ringkasan.total_bidang_sampel} sampel ditampilkan)
            </h2>
          </div>

          {/* Filter anomali */}
          <div className="flex flex-wrap items-center gap-2 mb-3 p-2.5 bg-slate-50 rounded-lg border border-slate-100">
            <span className="flex items-center gap-1 text-xs font-medium text-slate-500 shrink-0">
              <Filter size={13} /> Filter:
            </span>
            <select
              value={jenisFilter}
              onChange={(e) => setJenisFilter(e.target.value)}
              className="text-xs border border-slate-300 rounded-lg px-2.5 py-1.5 text-slate-600"
            >
              <option value="">Semua Jenis Anomali</option>
              {jenisOptions.map((j) => <option key={j} value={j}>{j}</option>)}
            </select>
            {['tinggi', 'sedang', 'rendah'].map((t) => (
              <label key={t} className="flex items-center gap-1.5 text-xs text-slate-600 capitalize bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 cursor-pointer">
                <input type="checkbox" checked={tingkatFilter.includes(t)} onChange={() => toggleTingkat(t)} className="rounded border-slate-300 text-blue-600" />
                {t}
              </label>
            ))}
            {(jenisFilter || tingkatFilter.length > 0) && (
              <button onClick={() => { setJenisFilter(''); setTingkatFilter([]) }} className="text-xs text-blue-600 font-medium hover:underline">
                Reset
              </button>
            )}
          </div>

          <MapView geojson={geojson} center={[kantor.lat, kantor.lng]} zoom={15} height="440px" onFeatureClick={setSelected} />
          <p className="text-[11px] text-slate-400 mt-2">
            Data yang ditampilkan merupakan sampel ilustratif untuk kebutuhan demonstrasi peta publik.
          </p>
        </div>

        <div className="card p-4">
          <h2 className="font-semibold text-slate-800 text-sm mb-3">Detail Bidang</h2>
          {!selected && <p className="text-xs text-slate-400">Klik salah satu bidang pada peta untuk melihat detailnya.</p>}
          {selected && (
            <dl className="text-xs space-y-2">
              <div className="flex justify-between"><dt className="text-slate-400">NIB</dt><dd className="font-medium text-slate-700">{selected.nib}</dd></div>
              <div className="flex justify-between items-center">
                <dt className="text-slate-400">Status</dt>
                <dd>{selected.status_anomali === 'anomali' ? <TingkatBadge tingkat={selected.tingkat_keparahan} /> : <span className="text-emerald-600 font-medium">Non-Anomali</span>}</dd>
              </div>
              {selected.jenis_anomali && (
                <div className="flex justify-between"><dt className="text-slate-400">Jenis Anomali</dt><dd className="text-slate-700 text-right">{selected.jenis_anomali}</dd></div>
              )}
              <div className="flex justify-between"><dt className="text-slate-400">Luas SU</dt><dd className="text-slate-700">{formatArea(selected.luas_su)}</dd></div>
              <div className="flex justify-between"><dt className="text-slate-400">Luas Geometri</dt><dd className="text-slate-700">{formatArea(selected.luas_geometri)}</dd></div>
            </dl>
          )}

          <div className="mt-5 pt-4 border-t border-slate-100">
            <p className="text-xs text-slate-500 mb-2">Ingin menindaklanjuti temuan anomali di kantor ini?</p>
            <Link to="/login" className="block text-center bg-navy-900 text-white text-xs font-medium rounded-lg py-2 hover:bg-navy-800">
              Masuk ke Dashboard Petugas
            </Link>
          </div>
        </div>
      </div>
    </div>
  )
}

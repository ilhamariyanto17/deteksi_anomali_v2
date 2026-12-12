import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ChevronRight, ChevronLeft, Plus, Minus, Home } from 'lucide-react'
import { apiGet, apiPost } from '../../api/client.js'
import { formatArea, formatDate } from '../../utils/format.js'
import { TingkatBadge } from '../../components/Badge.jsx'
import MapView from '../../components/MapView.jsx'

const TABS = ['Peta & Data', 'Orthophoto', 'Data SU', 'Hasil Deteksi AI', 'Riwayat']

const KEPUTUSAN_OPTIONS = [
  { value: 'valid_tidak_anomali', label: 'Valid (Tidak Anomali)' },
  { value: 'anomali', label: 'Anomali' },
  { value: 'perlu_survey_lapangan', label: 'Perlu Survey Lapangan' },
  { value: 'bukan_kewenangan_bpn', label: 'Bukan Kewenangan BPN' },
]

const LEGENDA = [
  { label: 'Geometri Bidang', color: '#FACC15' },
  { label: 'SU (Surat Ukur)', color: '#DC2626' },
  { label: 'Tetangga Bidang', color: '#3B82F6' },
]

export default function Pemeriksaan() {
  const { nib: nibParam } = useParams()
  const navigate = useNavigate()
  const [detail, setDetail] = useState(null)
  const [tab, setTab] = useState('Peta & Data')
  const [keputusan, setKeputusan] = useState('')
  const [tingkatOverride, setTingkatOverride] = useState('')
  const [catatan, setCatatan] = useState('')
  const [saving, setSaving] = useState(false)
  const [savedMsg, setSavedMsg] = useState('')

  useEffect(() => {
    async function load() {
      let nib = nibParam
      if (!nib) {
        const q = await apiGet('/pemeriksaan')
        nib = q.items?.[0]?.nib
      }
      if (!nib) return
      const d = await apiGet(`/pemeriksaan/${nib}`)
      setDetail(d)
      setKeputusan('')
      setTingkatOverride(d.bidang.tingkat_keparahan || '')
      setCatatan('')
      setSavedMsg('')
    }
    load()
  }, [nibParam])

  if (!detail) {
    return <main className="flex-1 flex items-center justify-center text-sm text-slate-400">Memuat data pemeriksaan...</main>
  }

  const b = detail.bidang

  const submit = async () => {
    if (!keputusan) return
    setSaving(true)
    await apiPost(`/pemeriksaan/${b.nib}`, { keputusan_operator: keputusan, catatan, diperiksa_oleh: 'Operator' })
    setSaving(false)
    setSavedMsg('Hasil pemeriksaan tersimpan.')
    if (detail.nib_berikutnya) {
      setTimeout(() => navigate(`/admin/pemeriksaan/${detail.nib_berikutnya}`), 700)
    }
  }

  return (
    <main className="flex-1 p-4 sm:p-6 space-y-4">
      <h1 className="font-bold text-slate-800 text-2xl">Pemeriksaan (Validasi)</h1>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm text-slate-500">
          <button onClick={() => navigate('/admin/anomali')} className="flex items-center gap-1 text-slate-500 hover:text-blue-600">
            <ChevronLeft size={15} /> Kembali
          </button>
          <span className="text-slate-300">|</span>
          <span className="font-semibold text-slate-800">NIB {b.nib}</span>
          <span className="text-slate-300">|</span>
          <span>{detail.posisi_antrian} dari {detail.total_antrian}</span>
        </div>
        <button
          disabled={!detail.nib_berikutnya}
          onClick={() => navigate(`/admin/pemeriksaan/${detail.nib_berikutnya}`)}
          className="flex items-center gap-1 text-sm bg-slate-800 text-white px-3 py-1.5 rounded-lg disabled:opacity-40"
        >
          Berikutnya <ChevronRight size={15} />
        </button>
      </div>

      <div className="flex gap-1 border-b border-slate-200 overflow-x-auto">
        {TABS.map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`px-3 py-2 text-sm font-medium whitespace-nowrap border-b-2 -mb-px transition-colors ${
              tab === t ? 'border-blue-600 text-blue-600' : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Peta */}
        <div className="card p-4 relative">
          <h2 className="font-semibold text-slate-800 text-sm mb-3">{tab}</h2>
          <div className="relative">
            <MapView
              geojson={{
                type: 'FeatureCollection',
                features: [
                  { type: 'Feature', geometry: b.geometry, properties: { status_anomali: 'anomali', tingkat_keparahan: b.tingkat_keparahan } },
                  ...(b.geometry_su && tab === 'Data SU' ? [{ type: 'Feature', geometry: b.geometry_su, properties: {} }] : []),
                ],
              }}
              center={[b.center_lat, b.center_lng]}
              zoom={17}
              height="380px"
              showScale={false}
            />
            <div className="absolute top-2 left-2 flex flex-col gap-1 bg-white rounded-lg shadow-card border border-slate-200 p-1 z-[400]">
              <button className="w-7 h-7 flex items-center justify-center hover:bg-slate-50 rounded"><Plus size={14} /></button>
              <button className="w-7 h-7 flex items-center justify-center hover:bg-slate-50 rounded"><Minus size={14} /></button>
              <button className="w-7 h-7 flex items-center justify-center hover:bg-slate-50 rounded"><Home size={13} /></button>
            </div>
            <div className="absolute bottom-2 left-2 bg-white/95 rounded-lg border border-slate-200 shadow-card p-2.5 z-[400]">
              <p className="text-[10px] font-semibold text-slate-500 mb-1.5">Legenda</p>
              <ul className="space-y-1">
                {LEGENDA.map((l) => (
                  <li key={l.label} className="flex items-center gap-1.5 text-[10px] text-slate-600">
                    <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ backgroundColor: l.color }} />
                    {l.label}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>

        {/* Data bidang + hasil pemeriksaan */}
        <div className="card p-4 space-y-5">
          <div>
            <h2 className="font-semibold text-slate-800 text-sm mb-2">Data Bidang</h2>
            <dl className="grid grid-cols-2 gap-y-2 text-xs">
              <dt className="text-slate-400">Desa/Kelurahan</dt><dd className="text-slate-700 text-right">{b.desa_kelurahan}</dd>
              <dt className="text-slate-400">Kecamatan</dt><dd className="text-slate-700 text-right">{b.kecamatan?.nama || b.kecamatan}</dd>
              <dt className="text-slate-400">Luas SU</dt><dd className="text-slate-700 text-right">{formatArea(b.luas_su)}</dd>
              <dt className="text-slate-400">Luas Geometri</dt><dd className="text-slate-700 text-right">{formatArea(b.luas_geometri)}</dd>
              <dt className="text-slate-400">Selisih Luas</dt><dd className="text-red-600 font-medium text-right">{formatArea(b.selisih_luas)} ({b.selisih_persen}%)</dd>
              <dt className="text-slate-400">Jenis Hak</dt><dd className="text-slate-700 text-right">{b.jenis_hak}</dd>
              <dt className="text-slate-400">No. Hak</dt><dd className="text-slate-700 text-right">{b.no_hak}</dd>
              <dt className="text-slate-400">Pemilik</dt><dd className="text-slate-700 text-right">{b.pemilik}</dd>
              <dt className="text-slate-400">Tgl Update</dt><dd className="text-slate-700 text-right">{formatDate(b.tgl_update)}</dd>
            </dl>
          </div>

          <div className="pt-4 border-t border-slate-100">
            <h2 className="font-semibold text-slate-800 text-sm mb-2">Hasil Pemeriksaan</h2>
            <dl className="space-y-2 text-xs">
              <div className="flex justify-between gap-2">
                <dt className="text-slate-400 shrink-0">Jenis Anomali</dt>
                <dd className="text-slate-700 text-right">
                  {(b.anomalis || []).map((a, i) => (a.jenis_anomali?.nama || a.jenis_anomali)).join(', ') || '-'}
                </dd>
              </div>
              <div className="flex justify-between items-center">
                <dt className="text-slate-400">Tingkat Keparahan</dt>
                <dd><TingkatBadge tingkat={b.tingkat_keparahan} /></dd>
              </div>
            </dl>
            <p className="text-xs text-slate-500 leading-relaxed bg-slate-50 rounded-lg p-2.5 mt-2">
              <b className="text-slate-600">Catatan Deteksi AI: </b>
              Terdapat tumpang tindih dengan 1 bidang tetangga dan selisih luas {b.selisih_persen}% terhadap Surat Ukur.
            </p>
          </div>
        </div>

        {/* Keputusan operator */}
        <div className="card p-4 space-y-4">
          <h2 className="font-semibold text-slate-800 text-sm">Keputusan Operator</h2>

          <div>
            <label className="text-xs font-medium text-slate-600 mb-1.5 block">Hasil Pemeriksaan</label>
            <div className="space-y-1.5">
              {KEPUTUSAN_OPTIONS.map((o) => (
                <label key={o.value} className="flex items-center gap-2 text-sm text-slate-600">
                  <input type="radio" name="keputusan" value={o.value} checked={keputusan === o.value} onChange={() => setKeputusan(o.value)} className="text-blue-600" />
                  {o.label}
                </label>
              ))}
            </div>
          </div>

          <div>
            <label className="text-xs font-medium text-slate-600 mb-1 block">Tingkat Keparahan</label>
            <select
              value={tingkatOverride}
              onChange={(e) => setTingkatOverride(e.target.value)}
              className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2"
            >
              <option value="tinggi">Tinggi</option>
              <option value="sedang">Sedang</option>
              <option value="rendah">Rendah</option>
            </select>
          </div>

          <div>
            <label className="text-xs font-medium text-slate-600 mb-1 block">Catatan Pemeriksaan</label>
            <textarea
              value={catatan}
              onChange={(e) => setCatatan(e.target.value)}
              placeholder="Catatan pemeriksaan (opsional)"
              rows={3}
              className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
            />
          </div>

          {savedMsg && <p className="text-xs text-emerald-600 font-medium">{savedMsg}</p>}

          <div className="flex gap-2 pt-1">
            <button
              disabled={!detail.posisi_antrian || detail.posisi_antrian <= 1}
              className="flex items-center gap-1 text-sm border border-slate-300 px-3 py-2 rounded-lg text-slate-600 disabled:opacity-40"
            >
              <ChevronLeft size={15} /> Sebelumnya
            </button>
            <button
              onClick={submit}
              disabled={!keputusan || saving}
              className="flex-1 bg-blue-600 text-white text-sm font-medium py-2 rounded-lg hover:bg-blue-700 disabled:opacity-50"
            >
              {saving ? 'Menyimpan...' : 'Simpan & Lanjut'}
            </button>
          </div>
        </div>
      </div>
    </main>
  )
}

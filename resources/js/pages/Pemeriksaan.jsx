import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ChevronRight, ChevronLeft } from 'lucide-react'
import { apiGet, apiPost } from '../api/client.js'
import { formatArea, formatDate } from '../utils/format.js'
import { TingkatBadge } from '../components/Badge.jsx'
import MapView from '../components/MapView.jsx'

const TABS = ['Peta & Data', 'Orthophoto', 'Data SU', 'Hasil Deteksi AI', 'Riwayat']

const KEPUTUSAN_OPTIONS = [
  { value: 'valid_tidak_anomali', label: 'Valid (Tidak Anomali)' },
  { value: 'anomali', label: 'Anomali' },
  { value: 'perlu_survey_lapangan', label: 'Perlu Survey Lapangan' },
  { value: 'bukan_kewenangan_bpn', label: 'Bukan Kewenangan BPN' },
]

export default function Pemeriksaan() {
  const { nib: nibParam } = useParams()
  const navigate = useNavigate()
  const [detail, setDetail] = useState(null)
  const [tab, setTab] = useState('Peta & Data')
  const [keputusan, setKeputusan] = useState('')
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
      setTimeout(() => navigate(`/pemeriksaan/${detail.nib_berikutnya}`), 700)
    }
  }

  return (
    <main className="flex-1 p-4 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm text-slate-500">
          <span className="font-semibold text-slate-800">NIB {b.nib}</span>
          <span className="text-slate-300">|</span>
          <span>{detail.posisi_antrian} dari {detail.total_antrian}</span>
        </div>
        <button
          disabled={!detail.nib_berikutnya}
          onClick={() => navigate(`/pemeriksaan/${detail.nib_berikutnya}`)}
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

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="card p-4">
          <h2 className="font-semibold text-slate-800 text-sm mb-3">{tab}</h2>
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
            height="360px"
            showScale={false}
          />
          <p className="text-[11px] text-slate-400 mt-2">
            Legenda: garis merah putus-putus = geometri hasil pengukuran, garis kuning = Surat Ukur (SU) lama.
          </p>
        </div>

        <div className="card p-4 space-y-4">
          <div>
            <h2 className="font-semibold text-slate-800 text-sm mb-2">Data Bidang</h2>
            <dl className="grid grid-cols-2 gap-y-1.5 text-xs">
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

          <div>
            <h2 className="font-semibold text-slate-800 text-sm mb-2">Hasil Deteksi AI</h2>
            <div className="flex items-center gap-2 mb-2">
              <span className="text-xs text-slate-500">Jenis Anomali:</span>
              {(b.anomalis || []).map((a, i) => (
                <span key={i} className="text-xs font-medium text-slate-700">{a.jenis_anomali?.nama || a.jenis_anomali}{i < (b.anomalis.length - 1) ? ',' : ''}</span>
              ))}
            </div>
            <div className="flex items-center gap-2 mb-2 text-xs">
              <span className="text-slate-500">Tingkat Keparahan:</span>
              <TingkatBadge tingkat={b.tingkat_keparahan} />
            </div>
            <p className="text-xs text-slate-500 leading-relaxed bg-slate-50 rounded-lg p-2.5">
              Terdapat tumpang tindih dengan 1 bidang tetangga dan selisih luas {b.selisih_persen}% terhadap Surat Ukur.
            </p>
          </div>

          <div>
            <h2 className="font-semibold text-slate-800 text-sm mb-2">Keputusan Operator</h2>
            <div className="space-y-1.5">
              {KEPUTUSAN_OPTIONS.map((o) => (
                <label key={o.value} className="flex items-center gap-2 text-sm text-slate-600">
                  <input type="radio" name="keputusan" value={o.value} checked={keputusan === o.value} onChange={() => setKeputusan(o.value)} className="text-blue-600" />
                  {o.label}
                </label>
              ))}
            </div>
            <textarea
              value={catatan}
              onChange={(e) => setCatatan(e.target.value)}
              placeholder="Catatan pemeriksaan (opsional)"
              rows={2}
              className="w-full mt-2 text-sm border border-slate-300 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
            />
          </div>

          {savedMsg && <p className="text-xs text-emerald-600 font-medium">{savedMsg}</p>}

          <div className="flex gap-2">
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

import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import {
  MousePointer2, Plus, Trash2, Move, Scissors, Combine, Magnet, Undo2, Redo2, Save,
  ChevronLeft, Minus, Home, History,
} from 'lucide-react'
import { apiGet, apiPost } from '../../api/client.js'
import { formatArea, formatDate, formatPercent } from '../../utils/format.js'
import GeometryEditor from '../../components/GeometryEditor.jsx'
import { polygonAreaM2, midpoint, geojsonToLatLngs, latLngsToGeojson } from '../../utils/geometry.js'

const TOOLS = [
  { key: 'select', label: 'Pilih', icon: MousePointer2 },
  { key: 'add', label: 'Tambah Vertex', icon: Plus },
  { key: 'delete', label: 'Hapus Vertex', icon: Trash2 },
  { key: 'move', label: 'Geser', icon: Move },
  { key: 'split', label: 'Split', icon: Scissors },
  { key: 'merge', label: 'Merge', icon: Combine },
  { key: 'snap', label: 'Snap', icon: Magnet },
]

export default function Perbaikan() {
  const { nib: nibParam } = useParams()
  const navigate = useNavigate()
  const [detail, setDetail] = useState(null)
  const [tool, setTool] = useState('select')
  const [vertices, setVertices] = useState([])
  const [history, setHistory] = useState([])
  const [historyIndex, setHistoryIndex] = useState(-1)
  const [selectedIndex, setSelectedIndex] = useState(null)
  const [saving, setSaving] = useState(false)
  const [savedMsg, setSavedMsg] = useState('')
  const [keterangan, setKeterangan] = useState('Penyesuaian batas sesuai hasil validasi.')
  const [showRiwayat, setShowRiwayat] = useState(false)
  const [modeEditor, setModeEditor] = useState(true)

  useEffect(() => {
    async function load() {
      let nib = nibParam || '32.15.0201.00456.00123'
      const d = await apiGet(`/perbaikan/${nib}`)
      setDetail(d)
      const v = geojsonToLatLngs(d.bidang.geometry)
      setVertices(v)
      setHistory([v])
      setHistoryIndex(0)
      setSelectedIndex(null)
      setSavedMsg('')
    }
    load()
  }, [nibParam])

  const pushHistory = (next) => {
    const trimmed = history.slice(0, historyIndex + 1)
    const newHistory = [...trimmed, next]
    setHistory(newHistory)
    setHistoryIndex(newHistory.length - 1)
    setVertices(next)
  }

  const handleDragVertex = (i, latlng) => {
    const next = vertices.map((v, idx) => (idx === i ? latlng : v))
    pushHistory(next)
  }

  const handleSelectVertex = (i) => {
    if (tool === 'delete') {
      if (vertices.length <= 3) return
      const next = vertices.filter((_, idx) => idx !== i)
      pushHistory(next)
      setSelectedIndex(null)
    } else {
      setSelectedIndex(i)
    }
  }

  const addVertexAtEdge = () => {
    const i = selectedIndex ?? 0
    const a = vertices[i]
    const b = vertices[(i + 1) % vertices.length]
    const mid = midpoint(a, b)
    const next = [...vertices.slice(0, i + 1), mid, ...vertices.slice(i + 1)]
    pushHistory(next)
  }

  const undo = () => {
    if (historyIndex <= 0) return
    const idx = historyIndex - 1
    setHistoryIndex(idx)
    setVertices(history[idx])
  }

  const redo = () => {
    if (historyIndex >= history.length - 1) return
    const idx = historyIndex + 1
    setHistoryIndex(idx)
    setVertices(history[idx])
  }

  const luasAwal = detail?.bidang.luas_geometri || 0
  const luasBaru = useMemo(() => Math.round(polygonAreaM2(vertices) * 100) / 100, [vertices])
  const selisih = +(luasBaru - luasAwal).toFixed(2)
  const selisihPersen = luasAwal ? +((selisih / luasAwal) * 100).toFixed(2) : 0

  const simpan = async () => {
    setSaving(true)
    await apiPost(`/perbaikan/${detail.bidang.nib}`, {
      geometry: latLngsToGeojson(vertices),
      luas_baru: luasBaru,
      jumlah_vertex: vertices.length,
      dibuat_oleh: 'operator1',
      keterangan,
    })
    setSaving(false)
    setSavedMsg('Perubahan geometri berhasil disimpan.')
  }

  if (!detail) {
    return <main className="flex-1 flex items-center justify-center text-sm text-slate-400">Memuat editor geometri...</main>
  }

  const b = detail.bidang
  const referenceVertices = b.geometry_su ? geojsonToLatLngs(b.geometry_su) : []

  return (
    <main className="flex-1 flex flex-col h-screen overflow-hidden">
      <div className="px-4 sm:px-6 py-3 border-b border-slate-200 bg-white space-y-2">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <h1 className="font-bold text-slate-800 text-2xl">Perbaikan (Editor Geometri)</h1>
          <label className="flex items-center gap-2 text-xs font-medium text-slate-600">
            Mode Editor
            <button
              onClick={() => setModeEditor((s) => !s)}
              className={`w-9 h-5 rounded-full transition-colors relative ${modeEditor ? 'bg-emerald-500' : 'bg-slate-300'}`}
            >
              <span className={`absolute top-0.5 w-4 h-4 rounded-full bg-white transition-transform ${modeEditor ? 'translate-x-4' : 'translate-x-0.5'}`} />
            </button>
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm text-slate-500">
            <button onClick={() => navigate('/admin/anomali')} className="flex items-center gap-1 text-slate-500 hover:text-blue-600">
              <ChevronLeft size={15} /> Kembali
            </button>
            <span className="text-slate-300">|</span>
            <span className="font-semibold text-slate-800">NIB {b.nib}</span>
          </div>

          <div className="flex items-center gap-1 flex-wrap">
            {TOOLS.map(({ key, label, icon: Icon }) => (
              <button
                key={key}
                onClick={() => (key === 'add' ? addVertexAtEdge() : setTool(key))}
                title={label}
                disabled={!modeEditor}
                className={`flex flex-col items-center gap-0.5 px-2.5 py-1.5 rounded-lg border text-[10px] font-medium disabled:opacity-40 ${
                  tool === key ? 'bg-blue-600 text-white border-blue-600' : 'border-slate-300 text-slate-600 hover:bg-slate-50'
                }`}
              >
                <Icon size={15} /> {label}
              </button>
            ))}
            <div className="w-px h-8 bg-slate-200 mx-1" />
            <button onClick={undo} disabled={!modeEditor || historyIndex <= 0} title="Undo" className="flex flex-col items-center gap-0.5 px-2.5 py-1.5 rounded-lg border border-slate-300 text-slate-600 text-[10px] font-medium hover:bg-slate-50 disabled:opacity-40">
              <Undo2 size={15} /> Undo
            </button>
            <button onClick={redo} disabled={!modeEditor || historyIndex >= history.length - 1} title="Redo" className="flex flex-col items-center gap-0.5 px-2.5 py-1.5 rounded-lg border border-slate-300 text-slate-600 text-[10px] font-medium hover:bg-slate-50 disabled:opacity-40">
              <Redo2 size={15} /> Redo
            </button>
            <button onClick={simpan} disabled={saving} className="flex flex-col items-center gap-0.5 px-3 py-1.5 rounded-lg bg-blue-600 text-white text-[10px] font-medium hover:bg-blue-700 disabled:opacity-50">
              <Save size={15} /> {saving ? '...' : 'Simpan'}
            </button>
          </div>
        </div>
      </div>

      <div className="flex-1 flex flex-col lg:flex-row overflow-hidden">
        <div className="flex-1 p-4">
          <div className="relative h-full">
            <GeometryEditor
              vertices={vertices}
              referenceVertices={referenceVertices}
              center={[b.center_lat, b.center_lng]}
              zoom={19}
              selectedIndex={selectedIndex}
              onSelectVertex={modeEditor ? handleSelectVertex : () => {}}
              onDragVertex={modeEditor ? handleDragVertex : () => {}}
            />
            <div className="absolute top-2 left-2 flex flex-col gap-1 bg-white rounded-lg shadow-card border border-slate-200 p-1 z-[400]">
              <button className="w-7 h-7 flex items-center justify-center hover:bg-slate-50 rounded"><Plus size={14} /></button>
              <button className="w-7 h-7 flex items-center justify-center hover:bg-slate-50 rounded"><Minus size={14} /></button>
              <button className="w-7 h-7 flex items-center justify-center hover:bg-slate-50 rounded"><Home size={13} /></button>
            </div>
          </div>
          <p className="text-[11px] text-slate-400 mt-2">
            Hijau = geometri hasil edit &middot; Kuning putus-putus = referensi Surat Ukur (SU) lama. Klik &amp; seret titik hijau untuk memindahkan vertex.
            Pilih tool &quot;Hapus Vertex&quot; lalu klik titik untuk menghapusnya.
          </p>
        </div>

        <aside className="w-full lg:w-80 shrink-0 border-t lg:border-t-0 lg:border-l border-slate-200 p-4 space-y-4 overflow-y-auto bg-white flex flex-col">
          <div>
            <h2 className="font-semibold text-slate-800 text-sm mb-2">Informasi Edit</h2>
            <dl className="text-xs space-y-1.5">
              <div className="flex justify-between"><dt className="text-slate-400">Luas Awal</dt><dd className="text-slate-700">{formatArea(luasAwal)}</dd></div>
              <div className="flex justify-between"><dt className="text-slate-400">Luas Baru</dt><dd className="text-slate-700 font-semibold">{formatArea(luasBaru)}</dd></div>
              <div className="flex justify-between">
                <dt className="text-slate-400">Selisih</dt>
                <dd className={selisih < 0 ? 'text-red-600 font-medium' : 'text-emerald-600 font-medium'}>
                  {selisih > 0 ? '+' : ''}{formatArea(selisih)} ({formatPercent(selisihPersen, 2)})
                </dd>
              </div>
              <div className="flex justify-between"><dt className="text-slate-400">Jumlah Vertex</dt><dd className="text-slate-700">{vertices.length}</dd></div>
            </dl>
          </div>

          <div className="pt-3 border-t border-slate-100">
            <h2 className="font-semibold text-slate-800 text-sm mb-2">Revisi</h2>
            <dl className="text-xs space-y-1.5">
              <div className="flex justify-between"><dt className="text-slate-400">Versi Saat Ini</dt><dd className="text-slate-700">{detail.versi_saat_ini}</dd></div>
              <div className="flex justify-between"><dt className="text-slate-400">Dibuat Oleh</dt><dd className="text-slate-700">operator1</dd></div>
              <div className="flex justify-between"><dt className="text-slate-400">Tanggal</dt><dd className="text-slate-700">{formatDate(new Date().toISOString())}</dd></div>
            </dl>
            <label className="text-xs font-medium text-slate-600 mt-2 mb-1 block">Keterangan</label>
            <textarea
              value={keterangan}
              onChange={(e) => setKeterangan(e.target.value)}
              rows={2}
              className="w-full text-xs border border-slate-300 rounded-lg px-2.5 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
            />
            <button onClick={() => setShowRiwayat((s) => !s)} className="flex items-center gap-1.5 text-xs text-blue-600 font-medium mt-2 hover:underline">
              <History size={13} /> {showRiwayat ? 'Sembunyikan' : 'Lihat'} Riwayat Revisi
            </button>
          </div>

          {showRiwayat && (
            <div className="pt-3 border-t border-slate-100">
              <h2 className="font-semibold text-slate-800 text-sm mb-2">Riwayat Revisi</h2>
              <ul className="space-y-2">
                {(b.riwayat_perbaikan || []).length === 0 && <li className="text-xs text-slate-400">Belum ada riwayat revisi.</li>}
                {(b.riwayat_perbaikan || []).map((r, i) => (
                  <li key={i} className="text-xs border border-slate-100 rounded-lg p-2.5">
                    <div className="flex justify-between font-medium text-slate-700"><span>{r.versi}</span><span>{r.dibuat_oleh}</span></div>
                    <p className="text-slate-500 mt-1">
                      {formatArea(r.luas_awal)} &rarr; {formatArea(r.luas_baru)} ({r.selisih_persen > 0 ? '+' : ''}{r.selisih_persen}%)
                    </p>
                    <p className="text-slate-400 mt-0.5">{r.keterangan}</p>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {savedMsg && <p className="text-xs text-emerald-600 font-medium">{savedMsg}</p>}

          <div className="flex-1" />
          <button
            onClick={simpan}
            disabled={saving}
            className="w-full bg-blue-600 text-white text-sm font-medium py-2.5 rounded-lg hover:bg-blue-700 disabled:opacity-60"
          >
            {saving ? 'Menyimpan...' : 'Simpan Perubahan'}
          </button>
        </aside>
      </div>
    </main>
  )
}

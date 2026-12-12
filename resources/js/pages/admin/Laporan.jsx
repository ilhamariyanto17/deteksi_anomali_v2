import { useEffect, useState } from 'react'
import { FileText, FileSpreadsheet, Download, FileBarChart, Map, Users, Wrench, CalendarDays } from 'lucide-react'
import { apiGet, apiPost } from '../../api/client.js'

const JENIS_STYLE = {
  ringkasan: { icon: FileBarChart, bg: 'bg-blue-100', color: 'text-blue-600' },
  per_wilayah: { icon: Map, bg: 'bg-red-100', color: 'text-red-600' },
  per_jenis: { icon: FileText, bg: 'bg-amber-100', color: 'text-amber-600' },
  petugas: { icon: Users, bg: 'bg-purple-100', color: 'text-purple-600' },
  perbaikan: { icon: Wrench, bg: 'bg-orange-100', color: 'text-orange-600' },
  bulanan: { icon: CalendarDays, bg: 'bg-teal-100', color: 'text-teal-600' },
}

export default function Laporan() {
  const [jenisList, setJenisList] = useState([])
  const [kecamatanList, setKecamatanList] = useState([])
  const [jenisAnomaliList, setJenisAnomaliList] = useState([])
  const [form, setForm] = useState({
    jenis_laporan: 'ringkasan', tingkat_wilayah: 'kecamatan', kecamatan_id: '',
    periode: '2024-05', jenis_anomali_id: '', format: 'pdf',
  })
  const [result, setResult] = useState(null)
  const [generating, setGenerating] = useState(false)

  useEffect(() => {
    apiGet('/laporan/jenis').then(setJenisList)
    apiGet('/wilayah').then((w) => setKecamatanList(w.kecamatan))
    apiGet('/pengaturan/jenis-anomali').then(setJenisAnomaliList)
  }, [])

  const generate = async () => {
    setGenerating(true)
    const res = await apiPost('/laporan/generate', form)
    setResult(res)
    setGenerating(false)
  }

  return (
    <main className="flex-1 p-4 sm:p-6 space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Laporan</h1>
        <p className="text-xs text-slate-500">Buat dan unduh laporan rekapitulasi anomali bidang tanah</p>
      </div>

      <div className="card p-4">
        <h2 className="font-semibold text-slate-800 text-sm mb-3">Jenis Laporan</h2>
        <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
          {jenisList.map((j) => {
            const style = JENIS_STYLE[j.key] || JENIS_STYLE.ringkasan
            const Icon = style.icon
            return (
              <button
                key={j.key}
                onClick={() => setForm((f) => ({ ...f, jenis_laporan: j.key }))}
                className={`flex items-start gap-3 text-left p-3 rounded-xl border transition-colors ${
                  form.jenis_laporan === j.key ? 'border-blue-500 bg-blue-50' : 'border-slate-200 hover:bg-slate-50'
                }`}
              >
                <div className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${style.bg} ${style.color}`}>
                  <Icon size={18} />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-800">{j.nama}</p>
                  <p className="text-[11px] text-slate-500 mt-0.5 leading-relaxed">{j.deskripsi}</p>
                </div>
              </button>
            )
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="card p-4 space-y-3">
          <h2 className="font-semibold text-slate-800 text-sm mb-1">Parameter Laporan</h2>

          <div>
            <label className="text-xs font-medium text-slate-600 mb-1 block">Wilayah</label>
            <select className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2">
              <option>Kab. Sleman</option>
            </select>
          </div>

          <div>
            <label className="text-xs font-medium text-slate-600 mb-1 block">Tingkat Wilayah</label>
            <select
              value={form.tingkat_wilayah}
              onChange={(e) => setForm((f) => ({ ...f, tingkat_wilayah: e.target.value }))}
              className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2"
            >
              <option value="kabupaten">Kabupaten</option>
              <option value="kecamatan">Kecamatan</option>
              <option value="desa">Desa/Kelurahan</option>
            </select>
          </div>

          <div>
            <label className="text-xs font-medium text-slate-600 mb-1 block">Kecamatan</label>
            <select
              value={form.kecamatan_id}
              onChange={(e) => setForm((f) => ({ ...f, kecamatan_id: e.target.value }))}
              className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2"
            >
              <option value="">Semua</option>
              {kecamatanList.map((k) => <option key={k.id} value={k.id}>{k.nama}</option>)}
            </select>
          </div>

          <div>
            <label className="text-xs font-medium text-slate-600 mb-1 block">Periode</label>
            <input
              type="month"
              value={form.periode}
              onChange={(e) => setForm((f) => ({ ...f, periode: e.target.value }))}
              className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2"
            />
          </div>

          <div>
            <label className="text-xs font-medium text-slate-600 mb-1 block">Jenis Anomali</label>
            <select
              value={form.jenis_anomali_id}
              onChange={(e) => setForm((f) => ({ ...f, jenis_anomali_id: e.target.value }))}
              className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2"
            >
              <option value="">Semua</option>
              {jenisAnomaliList.map((j) => <option key={j.id} value={j.id}>{j.nama}</option>)}
            </select>
          </div>

          <div>
            <label className="text-xs font-medium text-slate-600 mb-1.5 block">Format</label>
            <div className="flex gap-3">
              <label className="flex items-center gap-1.5 text-sm text-slate-600">
                <input type="radio" checked={form.format === 'pdf'} onChange={() => setForm((f) => ({ ...f, format: 'pdf' }))} /> PDF
              </label>
              <label className="flex items-center gap-1.5 text-sm text-slate-600">
                <input type="radio" checked={form.format === 'excel'} onChange={() => setForm((f) => ({ ...f, format: 'excel' }))} /> Excel
              </label>
            </div>
          </div>

          <button
            onClick={generate}
            disabled={generating}
            className="w-full flex items-center justify-center gap-2 bg-blue-600 text-white text-sm font-medium py-2.5 rounded-lg hover:bg-blue-700 disabled:opacity-60"
          >
            {form.format === 'pdf' ? <FileText size={16} /> : <FileSpreadsheet size={16} />}
            {generating ? 'Memproses...' : 'Generate Laporan'}
          </button>
        </div>

        <div className="card p-4">
          <h2 className="font-semibold text-slate-800 text-sm mb-3">Hasil</h2>
          {!result && <p className="text-xs text-slate-400">Laporan yang dihasilkan akan muncul di sini, lengkap dengan tautan unduh.</p>}
          {result && (
            <div className="flex items-center justify-between p-3 rounded-lg border border-slate-200 bg-slate-50">
              <div className="flex items-center gap-2 text-sm text-slate-700">
                <FileText size={18} className="text-blue-600" />
                {result.file_name}
              </div>
              <button className="flex items-center gap-1 text-xs text-blue-600 font-medium hover:underline">
                <Download size={14} /> Unduh
              </button>
            </div>
          )}
        </div>
      </div>
    </main>
  )
}

import { useEffect, useState } from 'react'
import { Plus, X } from 'lucide-react'
import { apiGet, apiPut } from '../../api/client.js'
import ThresholdBobotTab from '../../components/pengaturan/ThresholdBobotTab.jsx'
import PenggunaTab from '../../components/pengaturan/PenggunaTab.jsx'
import HakAksesTab from '../../components/pengaturan/HakAksesTab.jsx'
import BasemapTab from '../../components/pengaturan/BasemapTab.jsx'
import IntegrasiTab from '../../components/pengaturan/IntegrasiTab.jsx'

const TABS = ['Jenis Anomali', 'Threshold & Bobot', 'Pengguna', 'Hak Akses', 'Basemap', 'Integrasi']

export default function Pengaturan() {
  const [tab, setTab] = useState('Jenis Anomali')
  const [list, setList] = useState([])
  const [selected, setSelected] = useState(null)
  const [form, setForm] = useState(null)
  const [saving, setSaving] = useState(false)
  const [savedMsg, setSavedMsg] = useState('')
  const [showAturan, setShowAturan] = useState(false)

  useEffect(() => {
    apiGet('/pengaturan/jenis-anomali').then((data) => {
      setList(data)
      setSelected(data[0])
      setForm(data[0])
    })
  }, [])

  const select = (item) => {
    setSelected(item)
    setForm(item)
    setSavedMsg('')
  }

  const save = async () => {
    setSaving(true)
    await apiPut(`/pengaturan/jenis-anomali/${form.id}`, form)
    setList((l) => l.map((j) => (j.id === form.id ? form : j)))
    setSaving(false)
    setSavedMsg('Perubahan tersimpan.')
  }

  return (
    <main className="flex-1 p-4 sm:p-6 space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Pengaturan</h1>
        <p className="text-xs text-slate-500">Kelola konfigurasi jenis anomali, threshold deteksi, pengguna, dan integrasi sistem</p>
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

      {tab === 'Jenis Anomali' && form && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="card p-4">
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-semibold text-slate-800 text-sm">Daftar Jenis Anomali</h2>
              <button className="text-blue-600 hover:bg-blue-50 rounded-lg p-1"><Plus size={16} /></button>
            </div>
            <ul className="space-y-1">
              {list.map((j) => (
                <li key={j.id}>
                  <button
                    onClick={() => select(j)}
                    className={`w-full text-left px-3 py-2 rounded-lg text-sm flex items-center gap-2 ${
                      selected?.id === j.id ? 'bg-blue-50 text-blue-700 font-medium' : 'text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: j.warna }} />
                    <span className="truncate">{j.nama}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>

          <div className="lg:col-span-2 card p-4 space-y-3">
            <h2 className="font-semibold text-slate-800 text-sm mb-1">Detail Jenis Anomali</h2>

            <div>
              <label className="text-xs font-medium text-slate-600 mb-1 block">Nama</label>
              <input value={form.nama} onChange={(e) => setForm((f) => ({ ...f, nama: e.target.value }))} className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2" />
            </div>

            <div>
              <label className="text-xs font-medium text-slate-600 mb-1 block">Deskripsi</label>
              <textarea value={form.deskripsi || ''} onChange={(e) => setForm((f) => ({ ...f, deskripsi: e.target.value }))} rows={3} className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2" />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-slate-600 mb-1 block">Kode</label>
                <input value={form.kode} disabled className="w-full text-sm border border-slate-200 bg-slate-50 rounded-lg px-3 py-2 text-slate-500" />
              </div>
              <div>
                <label className="text-xs font-medium text-slate-600 mb-1 block">Bobot (Prioritas)</label>
                <select value={form.bobot} onChange={(e) => setForm((f) => ({ ...f, bobot: Number(e.target.value) }))} className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2">
                  {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n} {n === 5 ? '(Tinggi)' : n === 1 ? '(Rendah)' : ''}</option>)}
                </select>
              </div>
            </div>

            <div>
              <label className="text-xs font-medium text-slate-600 mb-1 block">Warna Peta</label>
              <div className="flex items-center gap-2">
                <input type="color" value={form.warna} onChange={(e) => setForm((f) => ({ ...f, warna: e.target.value }))} className="w-10 h-9 rounded border border-slate-300" />
                <input value={form.warna} onChange={(e) => setForm((f) => ({ ...f, warna: e.target.value }))} className="text-sm border border-slate-300 rounded-lg px-3 py-2 w-28" />
              </div>
            </div>

            <label className="flex items-center gap-2 text-sm text-slate-600">
              <input type="checkbox" checked={!!form.aktif} onChange={(e) => setForm((f) => ({ ...f, aktif: e.target.checked }))} className="rounded border-slate-300 text-blue-600" />
              Aktif
            </label>

            <button onClick={() => setShowAturan(true)} className="text-xs text-blue-600 font-medium hover:underline">
              Lihat aturan deteksi &rarr;
            </button>

            {savedMsg && <p className="text-xs text-emerald-600 font-medium">{savedMsg}</p>}

            <div className="flex justify-end gap-2 pt-2">
              <button onClick={() => setForm(selected)} className="text-sm border border-slate-300 px-4 py-2 rounded-lg text-slate-600 hover:bg-slate-50">Batal</button>
              <button onClick={save} disabled={saving} className="text-sm bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 disabled:opacity-60">
                {saving ? 'Menyimpan...' : 'Simpan Perubahan'}
              </button>
            </div>
          </div>
        </div>
      )}

      {showAturan && form && (
        <div className="fixed inset-0 bg-black/40 z-[2000] flex items-center justify-center p-4" onClick={() => setShowAturan(false)}>
          <div className="bg-white rounded-xl p-5 w-full max-w-md" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-semibold text-slate-800 text-sm">Aturan Deteksi &ndash; {form.nama}</h3>
              <button onClick={() => setShowAturan(false)} className="text-slate-400 hover:text-slate-600"><X size={16} /></button>
            </div>
            <p className="text-xs text-slate-500 leading-relaxed mb-3">{form.deskripsi}</p>
            <ul className="text-xs text-slate-600 space-y-1.5 list-disc pl-4">
              <li>Kode klasifikasi: <b>{form.kode}</b></li>
              <li>Bobot prioritas: <b>{form.bobot} {form.bobot === 5 ? '(Tinggi)' : form.bobot === 1 ? '(Rendah)' : ''}</b></li>
              <li>Deteksi dijalankan otomatis oleh model AI berdasarkan citra ortho &amp; data geometri terkini.</li>
              <li>Ambang batas (threshold) spesifik dapat disesuaikan pada tab &quot;Threshold &amp; Bobot&quot;.</li>
            </ul>
          </div>
        </div>
      )}

      {tab === 'Threshold & Bobot' && <ThresholdBobotTab />}
      {tab === 'Pengguna' && <PenggunaTab />}
      {tab === 'Hak Akses' && <HakAksesTab />}
      {tab === 'Basemap' && <BasemapTab />}
      {tab === 'Integrasi' && <IntegrasiTab />}
    </main>
  )
}

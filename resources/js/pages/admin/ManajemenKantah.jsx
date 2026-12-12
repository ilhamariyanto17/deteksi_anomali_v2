import { useEffect, useMemo, useState } from 'react'
import {
  Building2, Plus, Pencil, Trash2, X, Search, MapPin, Users, FolderKanban,
  Loader2, AlertCircle, CheckCircle2, ChevronRight,
} from 'lucide-react'
import {
  apiListKantah, apiCreateKantah, apiUpdateKantah, apiDeleteKantah,
  apiGetProvinsiNasional, apiGetKabupatenKotaNasional,
} from '../../api/client.js'

const EMPTY_FORM = { kode: '', nama: '', wilayah: '', provinsi_id: '', kabupaten_kota_id: '' }

export default function ManajemenKantah() {
  const [list, setList] = useState([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [toast, setToast] = useState(null) // { type: 'success'|'error', message }

  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState(null) // kantah row atau null (mode tambah)
  const [form, setForm] = useState(EMPTY_FORM)
  const [formErrors, setFormErrors] = useState({})
  const [saving, setSaving] = useState(false)

  const [provinsiList, setProvinsiList] = useState([])
  const [kabupatenList, setKabupatenList] = useState([])

  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)

  const load = async (searchTerm = search) => {
    setLoading(true)
    try {
      const data = await apiListKantah(searchTerm)
      setList(data)
    } catch (err) {
      setToast({ type: 'error', message: pesanError(err, 'Gagal memuat daftar kantah.') })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load('') }, []) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { apiGetProvinsiNasional().then(setProvinsiList).catch(() => {}) }, [])

  useEffect(() => {
    const t = setTimeout(() => load(search), 350)
    return () => clearTimeout(t)
  }, [search]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 3500)
    return () => clearTimeout(t)
  }, [toast])

  useEffect(() => {
    if (!form.provinsi_id) { setKabupatenList([]); return }
    apiGetKabupatenKotaNasional(form.provinsi_id).then(setKabupatenList).catch(() => setKabupatenList([]))
  }, [form.provinsi_id])

  const stats = useMemo(() => ({
    total: list.length,
    totalUser: list.reduce((a, k) => a + (k.users_count || 0), 0),
    totalProject: list.reduce((a, k) => a + (k.datasets_count || 0), 0),
  }), [list])

  const openTambah = () => {
    setEditing(null)
    setForm(EMPTY_FORM)
    setFormErrors({})
    setKabupatenList([])
    setModalOpen(true)
  }

  const openEdit = (k) => {
    setEditing(k)
    setForm({
      kode: k.kode,
      nama: k.nama,
      wilayah: k.wilayah || '',
      provinsi_id: k.provinsi_id || '',
      kabupaten_kota_id: k.kabupaten_kota_id || '',
    })
    setFormErrors({})
    setModalOpen(true)
  }

  const submit = async (e) => {
    e.preventDefault()
    setSaving(true)
    setFormErrors({})
    const payload = {
      ...form,
      provinsi_id: form.provinsi_id || null,
      kabupaten_kota_id: form.kabupaten_kota_id || null,
    }
    try {
      if (editing) {
        const updated = await apiUpdateKantah(editing.id, payload)
        setList((l) => l.map((k) => (k.id === editing.id ? updated : k)))
        setToast({ type: 'success', message: `Kantah "${updated.nama}" berhasil diperbarui.` })
      } else {
        const created = await apiCreateKantah(payload)
        setList((l) => [created, ...l])
        setToast({ type: 'success', message: `Kantah "${created.nama}" berhasil ditambahkan.` })
      }
      setModalOpen(false)
    } catch (err) {
      if (err?.response?.status === 422 && err.response.data?.errors) {
        setFormErrors(err.response.data.errors)
      } else {
        setToast({ type: 'error', message: pesanError(err, 'Gagal menyimpan data kantah.') })
      }
    } finally {
      setSaving(false)
    }
  }

  const confirmDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      const res = await apiDeleteKantah(deleteTarget.id)
      setList((l) => l.filter((k) => k.id !== deleteTarget.id))
      setToast({ type: 'success', message: res.message })
      setDeleteTarget(null)
    } catch (err) {
      setToast({ type: 'error', message: pesanError(err, 'Gagal menghapus kantah.') })
    } finally {
      setDeleting(false)
    }
  }

  return (
    <main className="flex-1 p-4 sm:p-6 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-[11px] font-medium text-slate-400 mb-1">
            <span>Administrasi</span><ChevronRight size={12} /><span className="text-slate-500">Manajemen Kantah</span>
          </div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <Building2 size={22} className="text-blue-600" /> Manajemen Kantah
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">Kelola daftar Kantor Pertanahan (Kantah) beserta wilayah kerjanya.</p>
        </div>
        <button onClick={openTambah} className="flex items-center justify-center gap-1.5 text-sm font-medium bg-blue-600 text-white px-4 py-2.5 rounded-lg hover:bg-blue-700 shadow-sm transition-colors shrink-0">
          <Plus size={16} /> Tambah Kantah
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <StatCard icon={Building2} label="Total Kantah" value={stats.total} color="blue" />
        <StatCard icon={Users} label="Total Pengguna Terdaftar" value={stats.totalUser} color="purple" />
        <StatCard icon={FolderKanban} label="Total Project" value={stats.totalProject} color="teal" />
      </div>

      <div className="card p-4">
        <div className="relative mb-3">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari kode, nama, atau wilayah kantah..."
            className="w-full sm:max-w-sm text-sm border border-slate-300 rounded-lg pl-9 pr-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
          />
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs whitespace-nowrap">
            <thead>
              <tr className="text-slate-400 text-left border-b border-slate-100">
                <th className="py-2 pr-2 font-medium">Kantah</th>
                <th className="py-2 pr-2 font-medium">Wilayah Kerja</th>
                <th className="py-2 pr-2 font-medium">Provinsi / Kab-Kota</th>
                <th className="py-2 pr-2 font-medium text-center">Pengguna</th>
                <th className="py-2 pr-2 font-medium text-center">Project</th>
                <th className="py-2 font-medium text-right">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {loading && (
                <tr><td colSpan={6} className="py-10 text-center text-slate-400"><Loader2 size={18} className="animate-spin inline mr-2" />Memuat data...</td></tr>
              )}
              {!loading && list.length === 0 && (
                <tr><td colSpan={6} className="py-10 text-center text-slate-400">
                  Belum ada kantah{search ? ` yang cocok dengan "${search}"` : ''}. Klik "Tambah Kantah" untuk menambahkan.
                </td></tr>
              )}
              {!loading && list.map((k) => (
                <tr key={k.id} className="border-b border-slate-50 last:border-0 hover:bg-slate-50/60 transition-colors">
                  <td className="py-2.5 pr-2">
                    <p className="font-medium text-slate-700">{k.nama}</p>
                    <p className="text-[11px] text-slate-400 font-mono">{k.kode}</p>
                  </td>
                  <td className="py-2.5 pr-2 text-slate-500">
                    {k.wilayah ? (<span className="flex items-center gap-1"><MapPin size={12} className="text-slate-400" />{k.wilayah}</span>) : <span className="text-slate-300">&mdash;</span>}
                  </td>
                  <td className="py-2.5 pr-2 text-slate-500">
                    {k.kabupaten_kota?.nama || k.provinsi?.nama
                      ? [k.kabupaten_kota?.nama, k.provinsi?.nama].filter(Boolean).join(', ')
                      : <span className="text-slate-300">&mdash;</span>}
                  </td>
                  <td className="py-2.5 pr-2 text-center">
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-purple-100 text-purple-700">{k.users_count}</span>
                  </td>
                  <td className="py-2.5 pr-2 text-center">
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-teal-100 text-teal-700">{k.datasets_count}</span>
                  </td>
                  <td className="py-2.5">
                    <div className="flex items-center justify-end gap-2">
                      <button title="Edit" onClick={() => openEdit(k)} className="text-slate-400 hover:text-blue-600 transition-colors"><Pencil size={14} /></button>
                      <button title="Hapus" onClick={() => setDeleteTarget(k)} className="text-slate-400 hover:text-red-600 transition-colors"><Trash2 size={14} /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 bg-black/40 z-[2000] flex items-center justify-center p-4" onClick={() => !saving && setModalOpen(false)}>
          <form onSubmit={submit} className="bg-white rounded-xl p-5 w-full max-w-md space-y-3.5 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-1">
              <h3 className="font-semibold text-slate-800 text-sm">{editing ? `Edit Kantah — ${editing.nama}` : 'Tambah Kantah Baru'}</h3>
              <button type="button" onClick={() => setModalOpen(false)} className="text-slate-400 hover:text-slate-600"><X size={16} /></button>
            </div>

            <Field label="Nama Kantah" error={formErrors.nama}>
              <input required value={form.nama} onChange={(e) => setForm((f) => ({ ...f, nama: e.target.value }))}
                placeholder="mis. Kantor Pertanahan Kota Cimahi"
                className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500" />
            </Field>

            <Field label="Kode Unik" error={formErrors.kode} hint="Huruf kecil, tanpa spasi — dipakai sebagai identitas sistem (mis. cimahi)">
              <input required value={form.kode} onChange={(e) => setForm((f) => ({ ...f, kode: e.target.value }))}
                placeholder="mis. cimahi"
                className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2 font-mono focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500" />
            </Field>

            <Field label="Deskripsi Wilayah Kerja" error={formErrors.wilayah}>
              <input value={form.wilayah} onChange={(e) => setForm((f) => ({ ...f, wilayah: e.target.value }))}
                placeholder="mis. Kota Cimahi / Kel. Padasuka"
                className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500" />
            </Field>

            <div className="grid grid-cols-2 gap-3">
              <Field label="Provinsi" error={formErrors.provinsi_id}>
                <select value={form.provinsi_id} onChange={(e) => setForm((f) => ({ ...f, provinsi_id: e.target.value, kabupaten_kota_id: '' }))}
                  className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500">
                  <option value="">Tidak ditentukan</option>
                  {provinsiList.map((p) => <option key={p.id} value={p.id}>{p.nama}</option>)}
                </select>
              </Field>
              <Field label="Kabupaten/Kota" error={formErrors.kabupaten_kota_id}>
                <select value={form.kabupaten_kota_id} onChange={(e) => setForm((f) => ({ ...f, kabupaten_kota_id: e.target.value }))}
                  disabled={!form.provinsi_id}
                  className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2 disabled:bg-slate-50 disabled:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500">
                  <option value="">Tidak ditentukan</option>
                  {kabupatenList.map((k) => <option key={k.id} value={k.id}>{k.nama}</option>)}
                </select>
              </Field>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setModalOpen(false)} className="text-sm border border-slate-300 px-4 py-2 rounded-lg text-slate-600 hover:bg-slate-50">Batal</button>
              <button type="submit" disabled={saving} className="text-sm bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 disabled:opacity-60 flex items-center gap-1.5">
                {saving && <Loader2 size={14} className="animate-spin" />} {editing ? 'Simpan Perubahan' : 'Tambah Kantah'}
              </button>
            </div>
          </form>
        </div>
      )}

      {deleteTarget && (
        <div className="fixed inset-0 bg-black/40 z-[2000] flex items-center justify-center p-4" onClick={() => !deleting && setDeleteTarget(null)}>
          <div className="bg-white rounded-xl p-5 w-full max-w-sm shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="w-10 h-10 rounded-full bg-red-100 text-red-600 flex items-center justify-center mb-3"><Trash2 size={18} /></div>
            <h3 className="font-semibold text-slate-800 text-sm mb-1">Hapus Kantah?</h3>
            <p className="text-xs text-slate-500 mb-4">Anda akan menghapus <b>{deleteTarget.nama}</b>. Tindakan ini tidak bisa dibatalkan.</p>
            <div className="flex justify-end gap-2">
              <button onClick={() => setDeleteTarget(null)} className="text-sm border border-slate-300 px-4 py-2 rounded-lg text-slate-600 hover:bg-slate-50">Batal</button>
              <button onClick={confirmDelete} disabled={deleting} className="text-sm bg-red-600 text-white px-4 py-2 rounded-lg hover:bg-red-700 disabled:opacity-60 flex items-center gap-1.5">
                {deleting && <Loader2 size={14} className="animate-spin" />} Hapus
              </button>
            </div>
          </div>
        </div>
      )}

      <Toast toast={toast} />
    </main>
  )
}

function StatCard({ icon: Icon, label, value, color }) {
  const colorMap = {
    blue: 'bg-blue-50 text-blue-600',
    purple: 'bg-purple-50 text-purple-600',
    teal: 'bg-teal-50 text-teal-600',
  }
  return (
    <div className="card p-4 flex items-center gap-3">
      <div className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${colorMap[color]}`}><Icon size={18} /></div>
      <div>
        <p className="text-xl font-bold text-slate-900 leading-tight">{value}</p>
        <p className="text-xs text-slate-500">{label}</p>
      </div>
    </div>
  )
}

function Field({ label, hint, error, children }) {
  return (
    <div>
      <label className="text-xs font-medium text-slate-600 mb-1 block">{label}</label>
      {children}
      {hint && !error && <p className="text-[11px] text-slate-400 mt-1">{hint}</p>}
      {error && <p className="text-[11px] text-red-600 mt-1">{Array.isArray(error) ? error[0] : error}</p>}
    </div>
  )
}

function Toast({ toast }) {
  if (!toast) return null
  const isSuccess = toast.type === 'success'
  return (
    <div className={`fixed bottom-5 right-5 z-[3000] flex items-center gap-2 px-4 py-3 rounded-lg shadow-lg text-sm font-medium text-white ${isSuccess ? 'bg-emerald-600' : 'bg-red-600'}`}>
      {isSuccess ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />} {toast.message}
    </div>
  )
}

function pesanError(err, fallback) {
  return err?.response?.data?.message || fallback
}

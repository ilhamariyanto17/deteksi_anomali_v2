import { useEffect, useMemo, useState } from 'react'
import {
  Users, UserPlus, Pencil, Trash2, X, Search, ShieldCheck, Building2,
  Loader2, AlertCircle, CheckCircle2, ChevronRight, KeyRound, Ban, Check,
} from 'lucide-react'
import { useAuth } from '../../auth/AuthContext.jsx'
import {
  apiListUsers, apiCreateUser, apiUpdateUser, apiDeleteUser, apiListKantah,
} from '../../api/client.js'

const EMPTY_FORM = {
  name: '', username: '', email: '', password: '',
  role: 'kantah', type: '', peran: '', kantah_id: '', is_active: true,
}

const ROLE_LABEL = { admin: 'Administrator', kantah: 'Petugas Kantah' }
const ROLE_COLOR = { admin: 'bg-purple-100 text-purple-700', kantah: 'bg-blue-100 text-blue-700' }
const TYPE_LABEL = { admin: 'Admin', checker: 'Checker', validator: 'Validator', operator: 'Operator' }
// Peran modul penilaian (users.peran): hanya admin. Tidak ada peran "penilai" terpisah, setiap validator adalah penilai.
const PERAN_LABEL = { admin: 'Admin' }
const PERAN_COLOR = {
  admin: 'bg-purple-100 text-purple-700',
}

export default function ManajemenPengguna() {
  const { user: me } = useAuth()

  const [list, setList] = useState([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [roleFilter, setRoleFilter] = useState('')
  const [toast, setToast] = useState(null)

  const [kantahOptions, setKantahOptions] = useState([])

  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState(null)
  const [form, setForm] = useState(EMPTY_FORM)
  const [resetPassword, setResetPassword] = useState(false)
  const [formErrors, setFormErrors] = useState({})
  const [saving, setSaving] = useState(false)

  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)

  const load = async (searchTerm = search, role = roleFilter) => {
    setLoading(true)
    try {
      const data = await apiListUsers({ search: searchTerm, role })
      setList(data)
    } catch (err) {
      setToast({ type: 'error', message: pesanError(err, 'Gagal memuat daftar pengguna.') })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load('', '') }, []) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { apiListKantah().then(setKantahOptions).catch(() => {}) }, [])

  useEffect(() => {
    const t = setTimeout(() => load(search, roleFilter), 350)
    return () => clearTimeout(t)
  }, [search, roleFilter]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 3500)
    return () => clearTimeout(t)
  }, [toast])

  const stats = useMemo(() => ({
    total: list.length,
    admin: list.filter((u) => u.role === 'admin').length,
    kantah: list.filter((u) => u.role === 'kantah').length,
    nonaktif: list.filter((u) => u.is_active === false).length,
  }), [list])

  const openTambah = () => {
    setEditing(null)
    setForm(EMPTY_FORM)
    setResetPassword(false)
    setFormErrors({})
    setModalOpen(true)
  }

  const openEdit = (u) => {
    setEditing(u)
    setForm({
      name: u.name, username: u.username, email: u.email || '', password: '',
      role: u.role, type: u.type || '', peran: u.role === 'admin' ? '' : (u.peran || ''),
      kantah_id: u.kantah?.id || '', is_active: u.is_active !== false,
    })
    setResetPassword(false)
    setFormErrors({})
    setModalOpen(true)
  }

  const submit = async (e) => {
    e.preventDefault()
    setSaving(true)
    setFormErrors({})
    const payload = {
      name: form.name,
      username: form.username,
      email: form.email || null,
      role: form.role,
      type: form.type || null,
      // Admin selalu berperan admin (dipaksa backend); akun kantah tanpa peran (validator dikenali dari tipe akun).
      peran: form.role === 'admin' ? 'admin' : null,
      kantah_id: form.role === 'kantah' ? (form.kantah_id || null) : null,
      is_active: form.is_active,
    }
    if (!editing || resetPassword) payload.password = form.password

    try {
      if (editing) {
        const updated = await apiUpdateUser(editing.id, payload)
        setList((l) => l.map((u) => (u.id === editing.id ? updated : u)))
        setToast({ type: 'success', message: `Akun "${updated.name}" berhasil diperbarui.` })
      } else {
        const created = await apiCreateUser(payload)
        setList((l) => [created, ...l])
        setToast({ type: 'success', message: `Akun "${created.name}" berhasil ditambahkan.` })
      }
      setModalOpen(false)
    } catch (err) {
      if (err?.response?.status === 422 && err.response.data?.errors) {
        setFormErrors(err.response.data.errors)
      } else {
        setToast({ type: 'error', message: pesanError(err, 'Gagal menyimpan akun pengguna.') })
      }
    } finally {
      setSaving(false)
    }
  }

  const toggleAktif = async (u) => {
    try {
      const updated = await apiUpdateUser(u.id, { is_active: !u.is_active })
      setList((l) => l.map((x) => (x.id === u.id ? updated : x)))
    } catch (err) {
      setToast({ type: 'error', message: pesanError(err, 'Gagal mengubah status akun.') })
    }
  }

  const confirmDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      const res = await apiDeleteUser(deleteTarget.id)
      setList((l) => l.filter((u) => u.id !== deleteTarget.id))
      setToast({ type: 'success', message: res.message })
      setDeleteTarget(null)
    } catch (err) {
      setToast({ type: 'error', message: pesanError(err, 'Gagal menghapus akun.') })
    } finally {
      setDeleting(false)
    }
  }

  return (
    <main className="flex-1 p-4 sm:p-6 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-[11px] font-medium text-slate-400 mb-1">
            <span>Administrasi</span><ChevronRight size={12} /><span className="text-slate-500">Manajemen Pengguna</span>
          </div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <Users size={22} className="text-blue-600" /> Manajemen Pengguna
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">Kelola akun login dashboard: administrator & petugas kantah.</p>
        </div>
        <button onClick={openTambah} className="flex items-center justify-center gap-1.5 text-sm font-medium bg-blue-600 text-white px-4 py-2.5 rounded-lg hover:bg-blue-700 shadow-sm transition-colors shrink-0">
          <UserPlus size={16} /> Tambah Pengguna
        </button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <StatCard icon={Users} label="Total Pengguna" value={stats.total} color="blue" />
        <StatCard icon={ShieldCheck} label="Administrator" value={stats.admin} color="purple" />
        <StatCard icon={Building2} label="Petugas Kantah" value={stats.kantah} color="teal" />
        <StatCard icon={Ban} label="Nonaktif" value={stats.nonaktif} color="red" />
      </div>

      <div className="card p-4">
        <div className="flex flex-col sm:flex-row gap-2 mb-3">
          <div className="relative flex-1 sm:max-w-sm">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama, username, atau email..."
              className="w-full text-sm border border-slate-300 rounded-lg pl-9 pr-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
            />
          </div>
          <div className="flex gap-1">
            {[['', 'Semua'], ['admin', 'Admin'], ['kantah', 'Kantah']].map(([val, label]) => (
              <button key={val} onClick={() => setRoleFilter(val)}
                className={`text-xs font-medium px-3 py-2 rounded-lg border transition-colors ${roleFilter === val ? 'bg-blue-600 text-white border-blue-600' : 'border-slate-300 text-slate-600 hover:bg-slate-50'}`}>
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs whitespace-nowrap">
            <thead>
              <tr className="text-slate-400 text-left border-b border-slate-100">
                <th className="py-2 pr-2 font-medium">Pengguna</th>
                <th className="py-2 pr-2 font-medium">Role</th>
                <th className="py-2 pr-2 font-medium">Type</th>
                <th className="py-2 pr-2 font-medium">Peran modul</th>
                <th className="py-2 pr-2 font-medium">Kantah</th>
                <th className="py-2 pr-2 font-medium">Status</th>
                <th className="py-2 font-medium text-right">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {loading && (
                <tr><td colSpan={7} className="py-10 text-center text-slate-400"><Loader2 size={18} className="animate-spin inline mr-2" />Memuat data...</td></tr>
              )}
              {!loading && list.length === 0 && (
                <tr><td colSpan={7} className="py-10 text-center text-slate-400">Tidak ada pengguna yang cocok.</td></tr>
              )}
              {!loading && list.map((u) => (
                <tr key={u.id} className="border-b border-slate-50 last:border-0 hover:bg-slate-50/60 transition-colors">
                  <td className="py-2.5 pr-2">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-full bg-slate-600 flex items-center justify-center text-[11px] font-semibold text-white shrink-0">
                        {u.name.split(' ').map((s) => s[0]).slice(0, 2).join('')}
                      </div>
                      <div className="min-w-0">
                        <p className="font-medium text-slate-700 truncate">{u.name} {u.id === me?.id && <span className="text-[10px] text-blue-500 font-normal">(Anda)</span>}</p>
                        <p className="text-[11px] text-slate-400 truncate">@{u.username}{u.email ? ` · ${u.email}` : ''}</p>
                      </div>
                    </div>
                  </td>
                  <td className="py-2.5 pr-2">
                    <span className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${ROLE_COLOR[u.role]}`}>{ROLE_LABEL[u.role]}</span>
                  </td>
                  <td className="py-2.5 pr-2 text-slate-500">{u.type ? TYPE_LABEL[u.type] : <span className="text-slate-300">&mdash;</span>}</td>
                  <td className="py-2.5 pr-2">
                    {u.peran
                      ? <span className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${PERAN_COLOR[u.peran] || 'bg-slate-100 text-slate-600'}`}>{PERAN_LABEL[u.peran] || u.peran}</span>
                      : <span className="text-slate-300">&mdash;</span>}
                  </td>
                  <td className="py-2.5 pr-2 text-slate-500">{u.kantah?.nama || <span className="text-slate-300">&mdash;</span>}</td>
                  <td className="py-2.5 pr-2">
                    <button onClick={() => toggleAktif(u)} disabled={u.id === me?.id}
                      className={`px-2 py-0.5 rounded-full text-[11px] font-medium transition-colors ${u.is_active !== false ? 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'} disabled:opacity-60 disabled:cursor-not-allowed`}>
                      {u.is_active !== false ? 'Aktif' : 'Nonaktif'}
                    </button>
                  </td>
                  <td className="py-2.5">
                    <div className="flex items-center justify-end gap-2">
                      <button title="Edit" onClick={() => openEdit(u)} className="text-slate-400 hover:text-blue-600 transition-colors"><Pencil size={14} /></button>
                      <button title="Hapus" onClick={() => setDeleteTarget(u)} className="text-slate-400 hover:text-red-600 transition-colors"><Trash2 size={14} /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 bg-black/40 z-[2000] flex items-center justify-center p-4 overflow-y-auto" onClick={() => !saving && setModalOpen(false)}>
          <form onSubmit={submit} className="bg-white rounded-xl p-5 w-full max-w-lg space-y-3.5 shadow-xl my-8" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-1">
              <h3 className="font-semibold text-slate-800 text-sm">{editing ? `Edit Pengguna — ${editing.name}` : 'Tambah Pengguna Baru'}</h3>
              <button type="button" onClick={() => setModalOpen(false)} className="text-slate-400 hover:text-slate-600"><X size={16} /></button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Field label="Nama Lengkap" error={formErrors.name}>
                <input required value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                  className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500" />
              </Field>
              <Field label="Username" error={formErrors.username}>
                <input required value={form.username} onChange={(e) => setForm((f) => ({ ...f, username: e.target.value }))}
                  className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500" />
              </Field>
            </div>

            <Field label="Email (opsional)" error={formErrors.email}>
              <input type="email" value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500" />
            </Field>

            {!editing && (
              <Field label="Password" error={formErrors.password}>
                <input required type="password" minLength={6} value={form.password} onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
                  className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500" />
              </Field>
            )}

            {editing && (
              <div className="border border-dashed border-slate-200 rounded-lg p-3">
                <label className="flex items-center gap-2 text-xs font-medium text-slate-600 mb-2">
                  <input type="checkbox" checked={resetPassword} onChange={(e) => setResetPassword(e.target.checked)} className="rounded border-slate-300 text-blue-600" />
                  <KeyRound size={13} /> Reset password akun ini
                </label>
                {resetPassword && (
                  <input required type="password" minLength={6} placeholder="Password baru" value={form.password} onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
                    className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500" />
                )}
                {formErrors.password && <p className="text-[11px] text-red-600 mt-1">{formErrors.password[0]}</p>}
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <Field label="Role (isolasi data)" error={formErrors.role} hint="Admin melihat semua kantah; Kantah hanya kantahnya sendiri">
                <select value={form.role} onChange={(e) => setForm((f) => ({ ...f, role: e.target.value, kantah_id: e.target.value === 'admin' ? '' : f.kantah_id }))}
                  disabled={editing?.id === me?.id}
                  className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2 disabled:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500">
                  <option value="kantah">Petugas Kantah</option>
                  <option value="admin">Administrator</option>
                </select>
              </Field>
              <Field label="Type (alur kerja/menu)" error={formErrors.type}>
                <select value={form.type} onChange={(e) => setForm((f) => ({ ...f, type: e.target.value }))}
                  className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500">
                  <option value="">Tidak ditentukan</option>
                  <option value="checker">Checker</option>
                  <option value="validator">Validator (penilai)</option>
                  <option value="operator">Operator (PARADIGM-A)</option>
                  <option value="admin">Admin</option>
                </select>
              </Field>
            </div>

            {form.role === 'kantah' && (
              <Field label="Kantah" error={formErrors.kantah_id}>
                <select required value={form.kantah_id} onChange={(e) => setForm((f) => ({ ...f, kantah_id: e.target.value }))}
                  className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500">
                  <option value="">Pilih kantah...</option>
                  {kantahOptions.map((k) => <option key={k.id} value={k.id}>{k.nama}</option>)}
                </select>
              </Field>
            )}

            <label className={`flex items-center gap-2 text-sm text-slate-600 ${editing?.id === me?.id ? 'opacity-50' : ''}`}>
              <input type="checkbox" checked={form.is_active} disabled={editing?.id === me?.id}
                onChange={(e) => setForm((f) => ({ ...f, is_active: e.target.checked }))} className="rounded border-slate-300 text-blue-600" />
              Akun aktif (bisa login)
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setModalOpen(false)} className="text-sm border border-slate-300 px-4 py-2 rounded-lg text-slate-600 hover:bg-slate-50">Batal</button>
              <button type="submit" disabled={saving} className="text-sm bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 disabled:opacity-60 flex items-center gap-1.5">
                {saving && <Loader2 size={14} className="animate-spin" />} {editing ? 'Simpan Perubahan' : 'Tambah Pengguna'}
              </button>
            </div>
          </form>
        </div>
      )}

      {deleteTarget && (
        <div className="fixed inset-0 bg-black/40 z-[2000] flex items-center justify-center p-4" onClick={() => !deleting && setDeleteTarget(null)}>
          <div className="bg-white rounded-xl p-5 w-full max-w-sm shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="w-10 h-10 rounded-full bg-red-100 text-red-600 flex items-center justify-center mb-3"><Trash2 size={18} /></div>
            <h3 className="font-semibold text-slate-800 text-sm mb-1">Hapus Pengguna?</h3>
            <p className="text-xs text-slate-500 mb-4">Anda akan menghapus akun <b>{deleteTarget.name}</b> (@{deleteTarget.username}). Tindakan ini tidak bisa dibatalkan.</p>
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
    red: 'bg-red-50 text-red-600',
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

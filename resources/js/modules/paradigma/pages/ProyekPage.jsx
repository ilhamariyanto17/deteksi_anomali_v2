import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight, FolderPlus, Plus } from 'lucide-react'
import { api } from '../api.js'
import { useAsync } from '../hooks.js'
import { PARADIGMA_PATH } from '../constants.js'
import { formatTanggal, pesanError } from '../util.js'
import { Badge, Button, EmptyState, ErrorBanner, Field, INPUT_CLASS, Modal, PageHeader, Spinner } from '../ui.jsx'

export default function ProyekPage() {
  const proyek = useAsync(() => api.daftarProyek(), [])
  const kantah = useAsync(() => api.daftarKantah().catch(() => []), [])

  const [buka, setBuka] = useState(false)
  const [nama, setNama] = useState('')
  const [deskripsi, setDeskripsi] = useState('')
  const [kantahId, setKantahId] = useState('')
  const [simpan, setSimpan] = useState(false)
  const [error, setError] = useState(null)

  const namaKantah = useMemo(
    () => Object.fromEntries((kantah.data || []).map((k) => [k.id, k.nama])),
    [kantah.data],
  )
  const daftar = proyek.data || []

  const tutup = () => {
    setBuka(false)
    setError(null)
  }

  const kirim = async (e) => {
    e.preventDefault()
    setSimpan(true)
    setError(null)
    try {
      await api.buatProyek({
        name: nama.trim(),
        description: deskripsi,
        kantah_id: kantahId ? Number(kantahId) : null,
      })
      setBuka(false)
      setNama('')
      setDeskripsi('')
      setKantahId('')
      proyek.reload()
    } catch (err) {
      setError(pesanError(err, 'Gagal membuat project.'))
    } finally {
      setSimpan(false)
    }
  }

  const tombolBaru = (
    <Button onClick={() => setBuka(true)}>
      <Plus size={16} /> Project baru
    </Button>
  )

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Workspace"
        title="Project"
        description="Kelompokkan dataset, konfigurasi, dan riwayat pemeriksaan per wilayah kerja."
        actions={tombolBaru}
      />

      {proyek.loading && <Spinner label="Memuat project..." />}
      <ErrorBanner message={proyek.error ? pesanError(proyek.error, 'Gagal memuat project.') : null} />

      {!proyek.loading && !proyek.error && daftar.length === 0 && (
        <EmptyState
          title="Belum ada project"
          description="Buat project pertama untuk mulai mengunggah dataset kadastral."
          action={
            <Button onClick={() => setBuka(true)}>
              <FolderPlus size={16} /> Buat project
            </Button>
          }
        />
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {daftar.map((p) => (
          <Link
            key={p.id}
            to={`${PARADIGMA_PATH}/proyek/${p.id}`}
            className="group rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-blue-300 hover:shadow"
          >
            <div className="mb-3 flex items-start justify-between">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
                <FolderPlus size={20} />
              </div>
              <ArrowUpRight size={18} className="text-slate-300 transition group-hover:text-blue-600" />
            </div>
            <h3 className="font-semibold text-slate-900 break-words">{p.name}</h3>
            <p className="mt-1 line-clamp-2 text-sm text-slate-500">{p.description || 'Tanpa deskripsi.'}</p>
            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-400">
              <span>Dibuat {formatTanggal(p.created_at)}</span>
              {p.kantah_id && <Badge tone="blue">{namaKantah[p.kantah_id] ? `Kantah ${namaKantah[p.kantah_id]}` : `Kantah #${p.kantah_id}`}</Badge>}
              {p.is_archived && <Badge>Arsip</Badge>}
            </div>
          </Link>
        ))}
      </div>

      {buka && (
        <Modal
          title="Project baru"
          onClose={tutup}
          footer={
            <>
              <Button kind="ghost" onClick={tutup}>Batal</Button>
              <Button type="submit" form="form-proyek-baru" disabled={simpan || !nama.trim()}>
                {simpan ? 'Menyimpan...' : 'Buat project'}
              </Button>
            </>
          }
        >
          <form id="form-proyek-baru" onSubmit={kirim} className="space-y-4">
            <ErrorBanner message={error} />
            <Field label="Nama project" hint="Contoh: Baros 2026 atau Kota Cimahi." required>
              <input className={INPUT_CLASS} value={nama} onChange={(e) => setNama(e.target.value)} maxLength={255} autoFocus />
            </Field>
            <Field label="Deskripsi">
              <textarea
                className={INPUT_CLASS}
                rows={3}
                value={deskripsi}
                onChange={(e) => setDeskripsi(e.target.value)}
                placeholder="Tujuan, wilayah, atau catatan project."
              />
            </Field>
            {(kantah.data || []).length > 0 && (
              <Field label="Kantah" hint="Opsional. Dipakai untuk membatasi akses per kantah di kemudian hari.">
                <select className={INPUT_CLASS} value={kantahId} onChange={(e) => setKantahId(e.target.value)}>
                  <option value="">— Belum ditentukan —</option>
                  {kantah.data.map((k) => (
                    <option key={k.id} value={k.id}>{k.nama}</option>
                  ))}
                </select>
              </Field>
            )}
          </form>
        </Modal>
      )}
    </div>
  )
}

import { useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, ArrowUpRight, Database, FileArchive, FilePlus2, Layers3, Trash2, UploadCloud } from 'lucide-react'
import { useAuth } from '../../../auth/AuthContext.jsx'
import { api } from '../api.js'
import { useAsync } from '../hooks.js'
import { ACTIVE_STATUSES, CHECK_BY_CODE, PARADIGMA_PATH } from '../constants.js'
import { angka, formatBytes, formatTanggal, pesanError } from '../util.js'
import {
  Badge, Button, Chip, ChipList, Counter, DatasetStatusBadge, EmptyState, ErrorBanner, Field, INPUT_CLASS,
  JobStatusBadge, Modal, PageHeader, Panel, ProgressBar, Spinner, TABLE_WRAP, TD, TH,
} from '../ui.jsx'

export default function ProyekDetailPage() {
  const { projectId = '' } = useParams()
  const { user } = useAuth()
  const navigate = useNavigate()
  const inputFile = useRef(null)

  const proyek = useAsync(() => api.ambilProyek(projectId), [projectId])
  const dataset = useAsync(() => api.daftarDataset(projectId), [projectId])
  const job = useAsync(() => api.daftarJob({ project_id: projectId }), [projectId], {
    interval: (data) => (Array.isArray(data) && data.some((j) => ACTIVE_STATUSES.has(j.status)) ? 3000 : false),
  })
  const kantah = useAsync(() => api.daftarKantah().catch(() => []), [])

  const [bukaUnggah, setBukaUnggah] = useState(false)
  const [berkas, setBerkas] = useState(null)
  const [namaDataset, setNamaDataset] = useState('')
  const [seret, setSeret] = useState(false)
  const [mengunggah, setMengunggah] = useState(false)
  const [persen, setPersen] = useState(0)
  const [error, setError] = useState(null)
  const [errorAksi, setErrorAksi] = useState(null)

  const namaKantah = useMemo(() => Object.fromEntries((kantah.data || []).map((k) => [k.id, k.nama])), [kantah.data])

  const pilihBerkas = (f) => {
    setBerkas(f)
    if (f && !namaDataset) setNamaDataset(f.name.replace(/\.[^.]+$/, ''))
  }

  const tutupUnggah = () => {
    if (mengunggah) return
    setBukaUnggah(false)
    setError(null)
    setPersen(0)
  }

  const kirimUnggah = async (e) => {
    e.preventDefault()
    if (!berkas) {
      setError('Pilih file terlebih dahulu.')
      return
    }
    setMengunggah(true)
    setError(null)
    setPersen(0)
    try {
      const hasil = await api.unggahDataset(
        projectId,
        berkas,
        namaDataset || berkas.name.replace(/\.[^.]+$/, ''),
        (ev) => ev.total && setPersen(Math.round((ev.loaded / ev.total) * 100)),
      )
      navigate(`${PARADIGMA_PATH}/dataset/${hasil.id}`)
    } catch (err) {
      setError(pesanError(err, 'Unggah gagal.'))
      setMengunggah(false)
    }
  }

  const hapusProyek = async () => {
    if (!proyek.data) return
    if (!window.confirm(`Hapus project "${proyek.data.name}"?\n\nSemua dataset dan job di project ini akan ikut terhapus.`)) return
    setErrorAksi(null)
    try {
      await api.hapusProyek(projectId)
      navigate(PARADIGMA_PATH)
    } catch (err) {
      setErrorAksi(pesanError(err, 'Gagal menghapus project.'))
    }
  }

  const hapusDataset = async (d) => {
    if (!window.confirm(`Hapus dataset "${d.name}"?\n\nSemua job yang menggunakan dataset ini akan ikut terhapus.`)) return
    setErrorAksi(null)
    try {
      await api.hapusDataset(d.id)
      dataset.reload()
      job.reload()
    } catch (err) {
      setErrorAksi(pesanError(err, 'Gagal menghapus dataset.'))
    }
  }

  const ubahKantah = async (nilai) => {
    setErrorAksi(null)
    try {
      await api.ubahProyek(projectId, { kantah_id: nilai ? Number(nilai) : null })
      proyek.reload()
    } catch (err) {
      setErrorAksi(pesanError(err, 'Gagal mengubah kantah.'))
    }
  }

  if (proyek.loading) return <Spinner label="Memuat project..." />
  if (proyek.error || !proyek.data) {
    return <ErrorBanner message="Project tidak ditemukan atau Anda tidak memiliki akses." />
  }

  const p = proyek.data
  const daftarDataset = dataset.data || []
  const daftarJob = job.data || []
  const isAdmin = user?.role === 'admin'

  return (
    <div className="space-y-5">
      <Link to={PARADIGMA_PATH} className="inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-800">
        <ArrowLeft size={16} /> Semua project
      </Link>

      <PageHeader
        eyebrow="Project"
        title={p.name}
        description={p.description || 'Tanpa deskripsi.'}
        actions={
          <>
            {(kantah.data || []).length > 0 && (
              <label className="flex items-center gap-2 text-sm text-slate-500">
                Kantah
                <select
                  className={`${INPUT_CLASS} !w-auto`}
                  value={p.kantah_id ?? ''}
                  onChange={(e) => ubahKantah(e.target.value)}
                >
                  <option value="">— Belum ditentukan —</option>
                  {kantah.data.map((k) => (
                    <option key={k.id} value={k.id}>{k.nama}</option>
                  ))}
                </select>
              </label>
            )}
            <Button onClick={() => setBukaUnggah(true)}>
              <UploadCloud size={16} /> Unggah dataset
            </Button>
            {isAdmin && (
              <Button kind="dangerGhost" onClick={hapusProyek}>
                <Trash2 size={16} /> Hapus project
              </Button>
            )}
          </>
        }
      />

      <ErrorBanner message={errorAksi} />
      {p.kantah_id && (
        <div>
          <Badge tone="blue">{namaKantah[p.kantah_id] ? `Kantah ${namaKantah[p.kantah_id]}` : `Kantah #${p.kantah_id}`}</Badge>
        </div>
      )}

      <Panel
        title="Dataset"
        description="Satu dataset dapat berisi banyak layer (ZIP Shapefile atau GeoPackage)."
        aside={<Counter>{daftarDataset.length} dataset</Counter>}
      >
        {dataset.loading && <Spinner label="Memuat dataset..." />}
        {!dataset.loading && daftarDataset.length === 0 && (
          <EmptyState
            title="Belum ada dataset"
            description="Unggah ZIP Shapefile atau GeoPackage yang berisi layer persil dan layer pendukung."
            action={
              <Button onClick={() => setBukaUnggah(true)}>
                <FilePlus2 size={16} /> Unggah dataset
              </Button>
            }
          />
        )}

        <div className="space-y-2">
          {daftarDataset.map((d) => (
            <div key={d.id} className="flex items-stretch gap-2">
              <Link
                to={`${PARADIGMA_PATH}/dataset/${d.id}`}
                className="flex min-w-0 flex-1 items-center gap-3 rounded-lg border border-slate-200 p-3 transition hover:border-blue-300 hover:bg-slate-50"
              >
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500">
                  {d.original_filename.endsWith('.gpkg') ? <Database size={20} /> : <FileArchive size={20} />}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <strong className="truncate text-sm text-slate-900">{d.name}</strong>
                    <DatasetStatusBadge status={d.status} />
                  </div>
                  <div className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-slate-500">
                    <span>{d.original_filename}</span>
                    <span>{d.layers.length} layer</span>
                    <span>{angka(d.feature_count)} fitur</span>
                    <span>{formatBytes(d.file_size)}</span>
                    <span>{formatTanggal(d.created_at)}</span>
                  </div>
                  {d.error_message && <div className="mt-1 text-xs text-red-600">{d.error_message}</div>}
                </div>
                <ArrowUpRight size={18} className="shrink-0 text-slate-300" />
              </Link>
              <Button kind="dangerGhost" small onClick={() => hapusDataset(d)} title="Hapus dataset" aria-label="Hapus dataset">
                <Trash2 size={16} />
              </Button>
            </div>
          ))}
        </div>
      </Panel>

      <Panel
        title="Job pemeriksaan"
        description="Riwayat eksekusi untuk project ini."
        aside={
          <Link to={`${PARADIGMA_PATH}/job?project_id=${projectId}`} className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50">
            Lihat semua
          </Link>
        }
      >
        {job.loading && <Spinner label="Memuat job..." />}
        {!job.loading && daftarJob.length === 0 && (
          <EmptyState title="Belum ada job" description="Buka dataset dan buat job setelah role layer serta field mapping lengkap." />
        )}
        {daftarJob.length > 0 && (
          <div className={TABLE_WRAP}>
            <table className="w-full">
              <thead className="border-b border-slate-200">
                <tr>
                  <th className={TH}>Job</th>
                  <th className={TH}>Status</th>
                  <th className={TH}>Pemeriksaan</th>
                  <th className={TH}>Progres</th>
                  <th className={TH}>Dibuat</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {daftarJob.slice(0, 6).map((j) => (
                  <tr key={j.id}>
                    <td className={TD}>
                      <Link to={`${PARADIGMA_PATH}/job/${j.id}`} className="font-medium text-blue-700 hover:underline">{j.name}</Link>
                    </td>
                    <td className={TD}><JobStatusBadge status={j.status} /></td>
                    <td className={TD}>
                      <ChipList>
                        {j.selected_checks.map((c) => <Chip key={c}>{CHECK_BY_CODE[c]?.short ?? c.toUpperCase()}</Chip>)}
                      </ChipList>
                    </td>
                    <td className={`${TD} min-w-[8rem]`}>
                      <div className="flex items-center gap-2">
                        <div className="flex-1"><ProgressBar value={j.progress} /></div>
                        <span className="text-xs text-slate-500">{Math.round(j.progress * 100)}%</span>
                      </div>
                    </td>
                    <td className={`${TD} whitespace-nowrap`}>{formatTanggal(j.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {bukaUnggah && (
        <Modal
          title="Unggah dataset"
          onClose={tutupUnggah}
          footer={
            <>
              <Button kind="ghost" onClick={tutupUnggah} disabled={mengunggah}>Batal</Button>
              <Button type="submit" form="form-unggah-dataset" disabled={mengunggah}>
                {mengunggah ? (persen < 100 ? `Mengunggah ${persen}%` : 'Memeriksa file...') : 'Unggah'}
              </Button>
            </>
          }
        >
          <form id="form-unggah-dataset" onSubmit={kirimUnggah} className="space-y-4">
            <ErrorBanner message={error} />
            <div
              className={`flex cursor-pointer flex-col items-center gap-1 rounded-xl border-2 border-dashed px-4 py-8 text-center transition ${
                seret ? 'border-blue-500 bg-blue-50' : 'border-slate-300 hover:border-blue-400'
              }`}
              onDragOver={(e) => { e.preventDefault(); setSeret(true) }}
              onDragLeave={() => setSeret(false)}
              onDrop={(e) => {
                e.preventDefault()
                setSeret(false)
                const f = e.dataTransfer.files?.[0]
                if (f) pilihBerkas(f)
              }}
              onClick={() => inputFile.current?.click()}
              role="button"
              tabIndex={0}
            >
              <UploadCloud size={28} className="text-slate-400" />
              <strong className="text-sm text-slate-800 break-all">{berkas ? berkas.name : 'Tarik file ke sini atau klik untuk memilih'}</strong>
              <span className="text-xs text-slate-500">ZIP Shapefile, GeoPackage (.gpkg), atau GeoJSON. Maks. 200 MB.</span>
              {berkas && <span className="text-xs text-slate-500">{formatBytes(berkas.size)}</span>}
              <input
                ref={inputFile}
                type="file"
                hidden
                accept=".zip,.gpkg,.geojson,.json,.shp,.gml,.kml"
                onChange={(e) => pilihBerkas(e.target.files?.[0] ?? null)}
              />
            </div>
            {mengunggah && <ProgressBar value={persen / 100} />}
            <Field label="Nama dataset" hint="Nama ini muncul di daftar dataset dan wizard job.">
              <input
                className={INPUT_CLASS}
                value={namaDataset}
                onChange={(e) => setNamaDataset(e.target.value)}
                placeholder="Contoh: Baros 2026"
                maxLength={255}
              />
            </Field>
            <div className="flex items-start gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
              <Layers3 size={16} className="mt-0.5 shrink-0" />
              <span>Jika ZIP berisi beberapa Shapefile, semuanya akan terdaftar sebagai layer dalam satu dataset.</span>
            </div>
          </form>
        </Modal>
      )}
    </div>
  )
}

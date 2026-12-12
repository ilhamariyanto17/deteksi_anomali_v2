import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  ArrowLeft, CheckCircle2, ChevronDown, ChevronUp, Clock, Download, FileArchive, FileJson, FileSpreadsheet, FileText, Layers3,
  Database, Map as MapIcon, Play, RefreshCw, ShieldCheck, Square, Trash2, XCircle,
} from 'lucide-react'
import { api } from '../api.js'
import { useAsync } from '../hooks.js'
import { ACTIVE_STATUSES, CHECKS, CHECK_BY_CODE, PARADIGMA_PATH, ROLE_BY_KEY } from '../constants.js'
import { angka, asNumber, formatBytes, formatTanggal, pesanError } from '../util.js'
import ResultsMap from '../ResultsMap.jsx'
import SimpanCleansingModal from '../SimpanCleansingModal.jsx'
import {
  Button, CheckCode, Chip, ChipList, Counter, EmptyState, ErrorBanner, JobStatusBadge, Notice, PageHeader, Panel,
  ProgressBar, Spinner, Stat,
} from '../ui.jsx'

const FORMAT_EKSPOR = [
  { key: 'gpkg', label: 'GeoPackage', icon: FileArchive },
  { key: 'shp', label: 'Shapefile (ZIP)', icon: FileArchive },
  { key: 'geojson', label: 'GeoJSON', icon: FileJson },
  { key: 'csv', label: 'CSV', icon: FileSpreadsheet },
]

const anomaliDari = (summary, kode) => {
  const v = summary?.[kode]
  return v && typeof v === 'object' && 'anomali' in v ? v : null
}

const mappingDari = (input) => {
  const v = input?.field_mapping?.mapping
  return v && typeof v === 'object' ? v : {}
}

function durasi(job) {
  if (!job.started_at) return '—'
  const mulai = new Date(job.started_at).getTime()
  const selesai = job.finished_at ? new Date(job.finished_at).getTime() : Date.now()
  const detik = Math.max(0, Math.round((selesai - mulai) / 1000))
  if (detik < 60) return `${detik} dtk`
  const menit = Math.floor(detik / 60)
  if (menit < 60) return `${menit} mnt ${detik % 60} dtk`
  return `${Math.floor(menit / 60)} jam ${menit % 60} mnt`
}

const NADA_EVENT = {
  error: 'border-red-500 bg-red-50',
  warning: 'border-amber-500 bg-amber-50',
  info: 'border-blue-500 bg-white',
}

function Gate0Metrik({ gate0 }) {
  const item = [
    ['Total masuk', gate0.total, ''],
    ['Tidak diproses', gate0.unprocessed_count, asNumber(gate0.unprocessed_count) === 0 ? 'text-emerald-600' : 'text-amber-600'],
    ['Lolos Gate 0', gate0.clean_count, 'text-emerald-600'],
    ['Geometri invalid', gate0.invalid_geometry_count, ''],
    ['Duplikat ID', gate0.duplicate_id_count, ''],
    ['Duplikat geometri', gate0.duplicate_geometry_count, ''],
  ]
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
      {item.map(([label, nilai, warna]) => (
        <div key={label} className="rounded-lg border border-slate-200 bg-white px-3 py-2">
          <span className="block text-xs text-slate-500">{label}</span>
          <strong className={`text-lg ${warna || 'text-slate-900'}`}>{angka(asNumber(nilai))}</strong>
        </div>
      ))}
    </div>
  )
}

export default function JobDetailPage() {
  const { jobId = '' } = useParams()
  const navigate = useNavigate()

  const job = useAsync(() => api.ambilJob(jobId), [jobId], {
    interval: (data) => (data && ACTIVE_STATUSES.has(data.status) ? 2500 : false),
  })
  const j = job.data
  const selesai = j?.status === 'completed'
  const layerQuery = useAsync(() => api.layerJob(jobId), [jobId, selesai], { enabled: Boolean(jobId) && selesai })
  const layers = layerQuery.data || []

  const [sibuk, setSibuk] = useState(false)
  const [errorAksi, setErrorAksi] = useState(null)
  const [mengekspor, setMengekspor] = useState(null)
  const [layerEkspor, setLayerEkspor] = useState([])
  const [modalCleansing, setModalCleansing] = useState(false)
  const [infoCleansing, setInfoCleansing] = useState(null)
  const [ringkasanKecil, setRingkasanKecil] = useState(false) // minimize panel Ringkasan anomali
  const [logKecil, setLogKecil] = useState(false) // minimize panel Log eksekusi

  const layerEksporEfektif = useMemo(() => {
    if (layerEkspor.length > 0) return layerEkspor
    const bawaan = ['persil', 'poin_overlap_gap'].filter((n) => layers.some((l) => l.name === n))
    return bawaan.length > 0 ? bawaan : layers.map((l) => l.name)
  }, [layerEkspor, layers])

  async function aksi(fn, { setelah } = {}) {
    setSibuk(true)
    setErrorAksi(null)
    try {
      await fn()
      if (setelah) setelah()
      else job.reload()
    } catch (err) {
      setErrorAksi(pesanError(err, 'Aksi tidak dapat dijalankan.'))
    } finally {
      setSibuk(false)
    }
  }

  async function onEkspor(format) {
    setMengekspor(format)
    setErrorAksi(null)
    try {
      const ekstensi = format === 'shp' ? 'zip' : format
      await api.eksporJob(jobId, format, layerEksporEfektif, `${j?.output_name ?? 'hasil'}_${format}.${ekstensi}`)
    } catch (err) {
      setErrorAksi(pesanError(err, 'Ekspor gagal.'))
    } finally {
      setMengekspor(null)
    }
  }

  async function onUnduhArtefak(a) {
    setErrorAksi(null)
    try {
      await api.unduhArtefak(jobId, a)
    } catch (err) {
      setErrorAksi(pesanError(err, 'Unduhan gagal.'))
    }
  }

  const onHapus = () => {
    if (!j) return
    if (!window.confirm(`Hapus job "${j.name}"? Tindakan ini tidak dapat dibatalkan.`)) return
    aksi(() => api.hapusJob(jobId), { setelah: () => navigate(`${PARADIGMA_PATH}/proyek/${j.project_id}`) })
  }

  if (job.loading) return <Spinner label="Memuat job..." />
  if (job.error && !j) return <ErrorBanner message="Job tidak ditemukan atau Anda tidak memiliki akses." />
  if (!j) return null

  const aktif = ACTIVE_STATUSES.has(j.status)
  const bisaMulai = ['draft', 'failed', 'cancelled'].includes(j.status)
  const gate0 = j.gate0_summary ?? {}
  const adaGate0 = Object.keys(gate0).length > 0
  const summary = j.summary ?? {}
  const totalPersil = asNumber(summary.total_persil)
  const totalTemuan = CHECKS.reduce((t, c) => t + asNumber(anomaliDari(summary, c.code)?.anomali), 0)
  const events = j.events ?? []
  const inputs = j.inputs ?? []
  const artefak = j.artifacts ?? []
  const artefakGate0 = artefak.find((a) => a.kind === 'gate0')
  const artefakSummary = artefak.find((a) => a.kind === 'summary')
  const artefakUtama = artefak.find((a) => a.kind === 'output') ?? artefakGate0

  return (
    <div className="space-y-5">
      <Link to={`${PARADIGMA_PATH}/proyek/${j.project_id}`} className="inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-800">
        <ArrowLeft size={16} /> Kembali ke project
      </Link>

      <PageHeader
        eyebrow="Job pemeriksaan"
        title={j.name}
        description={`${j.output_name}.gpkg · ${j.selected_checks.length} pemeriksaan · mesin ${j.engine.toUpperCase()}`}
        actions={
          <>
            <Button kind="ghost" onClick={() => job.reload()}>
              <RefreshCw size={16} /> Muat ulang
            </Button>
            {selesai && (
              <Button onClick={() => { setInfoCleansing(null); setModalCleansing(true) }}>
                <Database size={16} /> Simpan Data Plugin
              </Button>
            )}
            {bisaMulai && (
              <Button onClick={() => aksi(() => api.mulaiJob(jobId))} disabled={sibuk}>
                <Play size={16} /> {j.status === 'draft' ? 'Jalankan job' : 'Jalankan ulang'}
              </Button>
            )}
            {aktif && (
              <Button kind="danger" onClick={() => aksi(() => api.batalkanJob(jobId))} disabled={sibuk}>
                <Square size={15} /> Batalkan
              </Button>
            )}
            {!aktif && (
              <Button kind="dangerGhost" onClick={onHapus} disabled={sibuk}>
                <Trash2 size={16} /> Hapus
              </Button>
            )}
          </>
        }
      />

      <ErrorBanner message={errorAksi} />
      {infoCleansing && <Notice tone="success">{infoCleansing}</Notice>}
      {j.error_message && <ErrorBanner message={j.error_message} />}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label="Status" value={<JobStatusBadge status={j.status} />} />
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
          <p className="text-xs text-slate-500">Progres</p>
          <div className="mt-0.5 text-lg font-bold text-slate-900">{Math.round(j.progress * 100)}%</div>
          <div className="mt-1"><ProgressBar value={j.progress} /></div>
        </div>
        <Stat label="Total persil" value={totalPersil ? angka(totalPersil) : '—'} />
        <Stat label="Total temuan" value={totalTemuan ? angka(totalTemuan) : '—'} tone="danger" />
        <Stat label="Durasi" value={durasi(j)} />
      </div>

      {j.status === 'gate0_review' && (
        <Panel className="!border-amber-300 !bg-amber-50/50">
          <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-amber-100 text-amber-700">
                <ShieldCheck size={22} />
              </div>
              <div>
                <h2 className="text-base font-semibold text-slate-900">Gate 0 menunggu keputusan</h2>
                <p className="text-sm text-slate-600">
                  Persil yang tidak lolos Gate 0 dikeluarkan dari analisis. Tinjau ringkasan di bawah sebelum melanjutkan.
                </p>
              </div>
            </div>
            <div className="flex gap-2">
              <Button kind="ghost" onClick={() => aksi(() => api.keputusanGate0(jobId, 'stop'))} disabled={sibuk}>
                <XCircle size={16} /> Hentikan
              </Button>
              <Button onClick={() => aksi(() => api.keputusanGate0(jobId, 'continue'))} disabled={sibuk}>
                <CheckCircle2 size={16} /> Lanjutkan analisis
              </Button>
            </div>
          </div>
          <Gate0Metrik gate0={gate0} />
        </Panel>
      )}

      {adaGate0 && j.status !== 'gate0_review' && (
        <Panel
          title="Ringkasan Gate 0"
          description={`${angka(asNumber(gate0.clean_count))} dari ${angka(asNumber(gate0.total))} persil lolos dan masuk ke pipeline.`}
          aside={
            artefakGate0 && (
              <Button kind="ghost" small onClick={() => onUnduhArtefak(artefakGate0)}>
                <Download size={14} /> Unduh Gate 0
              </Button>
            )
          }
        >
          <Gate0Metrik gate0={gate0} />
        </Panel>
      )}

      {totalPersil > 0 && (
        <Panel
          title="Ringkasan anomali"
          description="Satu persil dapat memiliki lebih dari satu temuan. Persentase dihitung terhadap total persil hasil analisis."
          aside={
            <div className="flex items-center gap-2">
              <Counter>{angka(totalPersil)} persil</Counter>
              <Button kind="ghost" small onClick={() => setRingkasanKecil((v) => !v)} aria-expanded={!ringkasanKecil}>
                {ringkasanKecil ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
                {ringkasanKecil ? 'Perluas' : 'Minimalkan'}
              </Button>
            </div>
          }
        >
          {ringkasanKecil ? (
            // Tampilan minimize: satu baris ringkas berisi kode pemeriksaan + jumlah temuan.
            <div className="flex flex-wrap gap-2">
              {CHECKS.map((cek) => {
                const item = anomaliDari(summary, cek.code)
                return (
                  <span key={cek.code} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white py-1 pl-1 pr-3">
                    <CheckCode check={cek} />
                    <strong className="text-sm text-slate-900">{item ? angka(asNumber(item.anomali)) : '—'}</strong>
                  </span>
                )
              })}
            </div>
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {CHECKS.map((cek) => {
                  const item = anomaliDari(summary, cek.code)
                  const jumlah = asNumber(item?.anomali)
                  const persen = totalPersil > 0 ? (jumlah / totalPersil) * 100 : 0
                  return (
                    <article key={cek.code} className="rounded-lg border border-slate-200 bg-white p-3">
                      <div className="flex items-center gap-2.5">
                        <CheckCode check={cek} />
                        <h3 className="min-w-0 truncate text-[13px] font-semibold text-slate-800" title={cek.label}>{cek.label}</h3>
                      </div>

                      <div className="mt-2.5 flex items-end justify-between gap-2">
                        <strong className="text-xl font-bold leading-none text-slate-900">
                          {item ? angka(jumlah) : '—'}
                        </strong>
                        {item ? (
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">
                            {persen.toFixed(1)}%
                          </span>
                        ) : (
                          <span className="text-xs text-slate-400">Tidak dijalankan</span>
                        )}
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-500">persil anomali</p>

                      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100">
                        <div className="h-full rounded-full" style={{ width: `${Math.min(100, persen)}%`, background: cek.color }} />
                      </div>

                      {item && (
                        <dl className="mt-2.5 grid grid-cols-3 divide-x divide-slate-200 rounded-md bg-slate-50 py-1.5 text-center">
                          {[
                            ['Ya', item.ya],
                            ['Tidak', item.tidak],
                            ['Kosong', item.kosong],
                          ].map(([nama, nilai]) => (
                            <div key={nama} className="px-1">
                              <dd className="text-sm font-semibold text-slate-800">{angka(asNumber(nilai))}</dd>
                              <dt className="text-[11px] text-slate-500">{nama}</dt>
                            </div>
                          ))}
                        </dl>
                      )}
                    </article>
                  )
                })}
              </div>

              {summary.layer_counts && typeof summary.layer_counts === 'object' && (
                <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-3">
                  {Object.entries(summary.layer_counts).map(([nama, jumlah]) => (
                    <span key={nama} className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-1 text-xs text-slate-600">
                      <Layers3 size={14} />
                      {nama.replaceAll('_', ' ')}: <strong className="text-slate-800">{angka(asNumber(jumlah))}</strong>
                    </span>
                  ))}
                </div>
              )}
            </>
          )}
        </Panel>
      )}

      {selesai && (
        <Panel
          title="Peta hasil"
          description="Persil diwarnai berdasarkan ada/tidaknya temuan. Titik OG memakai warna per jenis."
          aside={
            <Counter>
              <MapIcon size={14} /> {layers.length} layer
            </Counter>
          }
        >
          {layerQuery.loading && <Spinner label="Memuat layer hasil..." />}
          {layerQuery.error && <ErrorBanner message={pesanError(layerQuery.error, 'Layer hasil tidak dapat dimuat.')} />}
          {!layerQuery.loading && layers.length > 0 && <ResultsMap jobId={jobId} layers={layers} />}
          {!layerQuery.loading && layers.length === 0 && !layerQuery.error && (
            <EmptyState title="Tidak ada layer hasil" description="GeoPackage hasil tidak berisi layer yang dapat ditampilkan." />
          )}
        </Panel>
      )}

      <div className="grid gap-5 xl:grid-cols-2">
        <Panel
          title="Unduhan & ekspor"
          description="GeoPackage adalah artefak otoritatif. Ekspor lain dihasilkan dari GeoPackage tersebut."
        >
          {artefak.length === 0 && <p className="text-sm text-slate-500">Artefak akan tersedia setelah tahap preprocessing selesai.</p>}

          <div className="space-y-2">
            {artefak.map((a) => {
              const Icon = a.kind === 'summary' ? FileText : a.kind === 'gate0' ? ShieldCheck : FileArchive
              return (
                <div key={a.id} className="flex items-center gap-3 rounded-lg border border-slate-200 p-2.5">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500">
                    <Icon size={18} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <strong className="block truncate text-sm text-slate-800">{a.name}</strong>
                    <span className="text-xs text-slate-500">{a.kind} · {formatBytes(a.size)} · {formatTanggal(a.created_at)}</span>
                  </div>
                  <Button kind="ghost" small onClick={() => onUnduhArtefak(a)}>
                    <Download size={14} /> Unduh
                  </Button>
                </div>
              )
            })}
          </div>

          {selesai && layers.length > 0 && (
            <div className="mt-5 space-y-3 border-t border-slate-200 pt-4">
              <div className="flex items-baseline justify-between">
                <strong className="text-sm text-slate-800">Ekspor layer terpilih</strong>
                <span className="text-xs text-slate-500">{layerEksporEfektif.length} dari {layers.length} layer</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {layers.map((layer) => {
                  const dicentang = layerEksporEfektif.includes(layer.name)
                  return (
                    <label key={layer.name} className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-700 hover:bg-slate-50">
                      <input
                        type="checkbox"
                        checked={dicentang}
                        onChange={() =>
                          setLayerEkspor(dicentang ? layerEksporEfektif.filter((n) => n !== layer.name) : [...layerEksporEfektif, layer.name])
                        }
                      />
                      <span>{layer.name.replaceAll('_', ' ')}</span>
                      <small className="text-slate-400">{angka(layer.feature_count)}</small>
                    </label>
                  )
                })}
              </div>
              <div className="grid grid-cols-2 gap-2">
                {FORMAT_EKSPOR.map(({ key, label, icon: Icon }) => (
                  <Button key={key} kind="ghost" onClick={() => onEkspor(key)} disabled={mengekspor !== null || layerEksporEfektif.length === 0}>
                    <Icon size={15} /> {mengekspor === key ? 'Menyiapkan...' : label}
                  </Button>
                ))}
              </div>
              {layerEksporEfektif.includes('vektor_pergeseran_icp') && (
                <Notice tone="warning">
                  Layer vektor ICP berisi lebih dari satu juta garis. Ekspor GeoJSON/CSV bisa sangat besar dan lambat.
                </Notice>
              )}
            </div>
          )}

          {selesai && (
            <div className="mt-5 space-y-3 border-t border-slate-200 pt-4">
              <div>
                <strong className="block text-sm text-slate-800">Data Plugin</strong>
                <span className="text-xs text-slate-500">
                  Kirim layer persil dan titik overlap/gap hasil job ini langsung ke sebuah project sebagai Data Sebelum Cleansing.
                </span>
              </div>
              <Button onClick={() => { setInfoCleansing(null); setModalCleansing(true) }}>
                <Database size={15} /> Simpan Data Plugin
              </Button>
            </div>
          )}
        </Panel>

        <Panel title="Informasi job" description="Snapshot konfigurasi dan input yang dipakai job ini.">
          <dl className="divide-y divide-slate-100 text-sm">
            {[
              ['Dibuat', formatTanggal(j.created_at)],
              ['Mulai', formatTanggal(j.started_at)],
              ['Selesai', formatTanggal(j.finished_at)],
              ['Target CRS', j.target_epsg ?? '—'],
              ['Config version', j.config_version_id ? j.config_version_id.slice(0, 8) : '—'],
              ['Akurasi foto', j.use_acc_foto ? 'Diaktifkan' : 'Tidak'],
              ['Keputusan Gate 0', j.gate0_decision ?? '—'],
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between gap-3 py-1.5">
                <dt className="text-slate-500">{k}</dt>
                <dd className="font-medium text-slate-800">{v}</dd>
              </div>
            ))}
          </dl>

          <div className="mt-4 space-y-2">
            <strong className="text-sm text-slate-800">Input layer</strong>
            {inputs.length === 0 && <p className="text-sm text-slate-500">Tidak ada input tercatat.</p>}
            {inputs.map((input) => {
              const mapping = mappingDari(input)
              const role = ROLE_BY_KEY[input.role]
              return (
                <details key={input.id} className="rounded-lg border border-slate-200 px-3 py-2">
                  <summary className="cursor-pointer text-sm">
                    <span className="font-medium text-slate-800">{role?.label ?? input.role}</span>{' '}
                    <small className="text-slate-400">{input.source_layer_name ?? input.source_path ?? '—'}</small>
                  </summary>
                  {Object.keys(mapping).length > 0 ? (
                    <div className="mt-2 space-y-1 text-xs">
                      {Object.entries(mapping).map(([k, v]) => (
                        <div key={k} className="flex justify-between gap-3">
                          <span className="text-slate-500">{k.replaceAll('_', ' ')}</span>
                          <code className="text-slate-800">{v || '—'}</code>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="mt-2 text-xs text-slate-500">Layer ini hanya memakai geometri.</p>
                  )}
                </details>
              )
            })}
          </div>

          <div className="mt-4">
            <ChipList>
              {j.selected_checks.map((c) => <Chip key={c}>{CHECK_BY_CODE[c]?.short ?? c.toUpperCase()}</Chip>)}
            </ChipList>
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            {artefakUtama && (
              <Button onClick={() => onUnduhArtefak(artefakUtama)}>
                <Download size={16} /> Unduh {artefakUtama.name}
              </Button>
            )}
            {artefakSummary && (
              <Button kind="ghost" onClick={() => onUnduhArtefak(artefakSummary)}>
                <FileText size={16} /> Unduh summary.json
              </Button>
            )}
          </div>
        </Panel>
      </div>

      <Panel
        title="Log eksekusi"
        description="Jejak tahapan job dari antrean hingga selesai."
        aside={
          <div className="flex items-center gap-2">
            <Counter><Clock size={14} /> {events.length} event</Counter>
            <Button kind="ghost" small onClick={() => setLogKecil((v) => !v)} aria-expanded={!logKecil}>
              {logKecil ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
              {logKecil ? 'Perluas' : 'Minimalkan'}
            </Button>
          </div>
        }
      >
        {logKecil && events.length > 0 && (
          // Tampilan minimize: hanya event terakhir.
          <p className="truncate text-sm text-slate-600">
            <strong className="text-slate-800">{events[events.length - 1].stage}</strong>
            {' — '}{events[events.length - 1].message}
          </p>
        )}
        {events.length === 0 && <p className="text-sm text-slate-500">Belum ada event.</p>}
        {!logKecil && events.length > 0 && (
          <ol className="space-y-2">
            {events.map((ev) => (
              <li key={ev.id} className={`rounded-lg border-l-4 border-y border-r border-y-slate-100 border-r-slate-100 px-3 py-2 ${NADA_EVENT[ev.level] || NADA_EVENT.info}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <strong className="text-sm text-slate-800">{ev.stage}</strong>
                  <span className="text-xs text-slate-500">{formatTanggal(ev.created_at)}</span>
                </div>
                <p className="mt-0.5 text-sm text-slate-600">{ev.message}</p>
                {ev.progress !== null && ev.progress !== undefined && (
                  <div className="mt-1.5 flex items-center gap-2">
                    <div className="flex-1"><ProgressBar value={ev.progress} /></div>
                    <span className="text-xs text-slate-500">{Math.round(ev.progress * 100)}%</span>
                  </div>
                )}
              </li>
            ))}
          </ol>
        )}
      </Panel>

      {modalCleansing && (
        <SimpanCleansingModal
          job={j}
          onClose={() => setModalCleansing(false)}
          onSelesai={(r) => setInfoCleansing(r.message)}
        />
      )}
    </div>
  )
}

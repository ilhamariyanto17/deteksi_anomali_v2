import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Database, FileStack } from 'lucide-react'
import { api } from '../api.js'
import { useAsync } from '../hooks.js'
import { CHECK_BY_CODE, PARADIGMA_PATH } from '../constants.js'
import { formatTanggal, pesanError } from '../util.js'
import SimpanCleansingModal from '../SimpanCleansingModal.jsx'
import {
  Button, Chip, ChipList, EmptyState, ErrorBanner, INPUT_CLASS, JobStatusBadge, Notice, PageHeader, Panel, ProgressBar, Spinner, Stat,
  TABLE_WRAP, TD, TH,
} from '../ui.jsx'

const BERJALAN = ['queued', 'validating', 'preprocessing', 'queued_analysis', 'running', 'finalizing']

export default function JobPage() {
  const [params, setParams] = useSearchParams()
  const projectId = params.get('project_id') ?? ''

  const proyek = useAsync(() => api.daftarProyek(), [])
  const job = useAsync(() => api.daftarJob(projectId ? { project_id: projectId } : {}), [projectId], {
    interval: (data) => (Array.isArray(data) && data.some((j) => [...BERJALAN, 'gate0_review'].includes(j.status)) ? 3000 : false),
  })

  const namaProyek = useMemo(() => Object.fromEntries((proyek.data || []).map((p) => [p.id, p.name])), [proyek.data])
  const daftar = job.data || []
  const [jobCleansing, setJobCleansing] = useState(null)
  const [infoCleansing, setInfoCleansing] = useState(null)

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Riwayat"
        title="Job pemeriksaan"
        description="Pantau antrean, review Gate 0, dan unduh hasil analisis."
        actions={
          <select
            className={`${INPUT_CLASS} !w-64`}
            value={projectId}
            onChange={(e) => (e.target.value ? setParams({ project_id: e.target.value }) : setParams({}))}
          >
            <option value="">Semua project</option>
            {(proyek.data || []).map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Total job" value={daftar.length} />
        <Stat label="Berjalan" value={daftar.filter((j) => BERJALAN.includes(j.status)).length} tone="warning" />
        <Stat label="Review Gate 0" value={daftar.filter((j) => j.status === 'gate0_review').length} tone="danger" />
        <Stat label="Selesai" value={daftar.filter((j) => j.status === 'completed').length} tone="success" />
      </div>

      {job.loading && <Spinner label="Memuat job..." />}
      {infoCleansing && <Notice tone="success">{infoCleansing}</Notice>}
      <ErrorBanner message={job.error ? pesanError(job.error, 'Gagal memuat job.') : null} />

      {!job.loading && !job.error && daftar.length === 0 && (
        <EmptyState
          title="Belum ada job"
          description="Buka dataset di sebuah project, lengkapi role dan mapping, lalu buat job pemeriksaan."
          action={
            <Link to={PARADIGMA_PATH} className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700">
              <FileStack size={16} /> Pilih project
            </Link>
          }
        />
      )}

      {daftar.length > 0 && (
        <Panel>
          <div className={TABLE_WRAP}>
            <table className="w-full">
              <thead className="border-b border-slate-200">
                <tr>
                  <th className={TH}>Job</th>
                  <th className={TH}>Project</th>
                  <th className={TH}>Status</th>
                  <th className={TH}>Pemeriksaan</th>
                  <th className={TH}>Progres</th>
                  <th className={TH}>Dibuat</th>
                  <th className={TH}>Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {daftar.map((j) => (
                  <tr key={j.id}>
                    <td className={TD}>
                      <Link to={`${PARADIGMA_PATH}/job/${j.id}`} className="font-medium text-blue-700 hover:underline">{j.name}</Link>
                      <div className="text-xs text-slate-400">{j.output_name}.gpkg</div>
                    </td>
                    <td className={TD}>{namaProyek[j.project_id] ?? '—'}</td>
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
                    <td className={`${TD} whitespace-nowrap`}>
                      {j.status === 'completed' ? (
                        <Button kind="ghost" small onClick={() => { setInfoCleansing(null); setJobCleansing(j) }}>
                          <Database size={14} /> Simpan Data Plugin
                        </Button>
                      ) : (
                        <span className="text-xs text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}

      {jobCleansing && (
        <SimpanCleansingModal
          job={jobCleansing}
          onClose={() => setJobCleansing(null)}
          onSelesai={(r) => setInfoCleansing(r.message)}
        />
      )}
    </div>
  )
}

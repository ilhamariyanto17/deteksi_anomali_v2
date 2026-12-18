import { useEffect, useMemo, useState } from 'react'
import { Save, Settings2, ShieldCheck, SlidersHorizontal } from 'lucide-react'
import { useAuth } from '../../../auth/AuthContext.jsx'
import { api } from '../api.js'
import { useAsync } from '../hooks.js'
import { formatTanggal, pesanError } from '../util.js'
import { Badge, Button, ErrorBanner, Field, INPUT_CLASS, Notice, PageHeader, Panel, Spinner } from '../ui.jsx'

// Tiap parameter punya beberapa kemungkinan path: config V2 (bagian gap/overlap/other terpisah) lebih dulu,
// lalu config V6 lama (overlap_gap gabungan).
const PARAMETER_KUNCI = [
  { paths: ['bidang_tidak_tepat.threshold_displacement'], label: 'Ambang pergeseran ICP', hint: 'meter' },
  { paths: ['luas_su.selisih_threshold'], label: 'Ambang selisih luas SU', hint: 'rasio' },
  { paths: ['administrasi.threshold_luar_batas'], label: 'Ambang luar batas admin', hint: 'rasio' },
  { paths: ['non_bidang.polygon_overlap_threshold'], label: 'Ambang overlap non-bidang', hint: 'rasio' },
  { paths: ['block_formation_gap.tol', 'block_formation_overlap_gap.tol'], label: 'Toleransi blok gap', hint: 'meter' },
  { paths: ['luas_seragam.min_block_persil'], label: 'Minimum persil per blok LS', hint: 'persil' },
  { paths: ['gap.internal_gap_buffer', 'overlap_gap.internal_gap_buffer'], label: 'Buffer gap internal', hint: 'meter' },
  { paths: ['performance.max_workers'], label: 'Max worker pipeline', hint: 'worker' },
]

function bacaPath(config, path) {
  return path.split('.').reduce((cur, kunci) => (cur && typeof cur === 'object' && kunci in cur ? cur[kunci] : undefined), config)
}

function bacaPathPertama(config, paths) {
  for (const path of paths) {
    const nilai = bacaPath(config, path)
    if (nilai !== undefined) return nilai
  }
  return undefined
}

function tampilNilai(v) {
  if (v === undefined || v === null) return '—'
  if (Array.isArray(v)) return v.join(', ')
  if (typeof v === 'object') return JSON.stringify(v)
  return String(v)
}

export default function KonfigurasiPage() {
  const { user } = useAuth()
  const isAdmin = user?.role === 'admin'

  const versi = useAsync(() => api.daftarKonfigurasi(), [])
  const aktif = useAsync(() => api.konfigurasiAktif().catch(() => null), [])

  const [dipilih, setDipilih] = useState(null)
  const [editor, setEditor] = useState('')
  const [nama, setNama] = useState('')
  const [aktifkan, setAktifkan] = useState(true)
  const [error, setError] = useState(null)
  const [info, setInfo] = useState(null)
  const [menyimpan, setMenyimpan] = useState(false)

  useEffect(() => {
    if (dipilih) return
    if (aktif.data) setDipilih(aktif.data.id)
    else if (versi.data && versi.data.length > 0) setDipilih(versi.data[0].id)
  }, [aktif.data, versi.data, dipilih])

  const detail = useAsync(() => api.ambilKonfigurasi(dipilih), [dipilih], { enabled: Boolean(dipilih) })
  const d = detail.data

  useEffect(() => {
    if (!d) return
    setEditor(JSON.stringify(d.config, null, 2))
    setNama(`${d.name} (revisi)`)
    setError(null)
  }, [d])

  const terurai = useMemo(() => {
    if (!editor.trim()) return null
    try {
      const nilai = JSON.parse(editor)
      return nilai && typeof nilai === 'object' && !Array.isArray(nilai) ? nilai : null
    } catch {
      return null
    }
  }, [editor])

  async function onSimpan() {
    setInfo(null)
    if (!terurai) return setError('JSON tidak valid. Periksa tanda kurung, koma, dan tanda kutip.')
    if (!nama.trim()) return setError('Nama versi wajib diisi.')
    setMenyimpan(true)
    setError(null)
    try {
      const baru = await api.simpanKonfigurasi({ name: nama.trim(), config: terurai, activate: aktifkan })
      versi.reload()
      aktif.reload()
      setDipilih(baru.id)
      setInfo(`Config versi ${baru.version} tersimpan.`)
    } catch (err) {
      setError(pesanError(err, 'Config gagal disimpan.'))
    } finally {
      setMenyimpan(false)
    }
  }

  async function onAktifkan(id) {
    setError(null)
    setInfo(null)
    try {
      const v = await api.aktifkanKonfigurasi(id)
      versi.reload()
      aktif.reload()
      detail.reload()
      setInfo(`Config versi ${v.version} sekarang aktif.`)
    } catch (err) {
      setError(pesanError(err, 'Config gagal diaktifkan.'))
    }
  }

  const daftar = versi.data || []
  const sedangAktif = aktif.data

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Administrasi"
        title="Konfigurasi mesin"
        description="Setiap job memakai snapshot config saat dibuat. Perubahan hanya berlaku untuk job baru."
        actions={
          sedangAktif && (
            <Badge tone="green">
              <ShieldCheck size={14} /> Aktif: versi {sedangAktif.version}
            </Badge>
          )
        }
      />

      {!isAdmin && (
        <Notice tone="info">Konfigurasi dapat dilihat oleh operator, tetapi hanya admin yang dapat menyimpan atau mengaktifkan versi.</Notice>
      )}
      <ErrorBanner message={error} />
      <Notice>{info}</Notice>
      {versi.loading && <Spinner label="Memuat config..." />}
      <ErrorBanner message={versi.error ? pesanError(versi.error, 'Gagal memuat config.') : null} />

      <div className="grid gap-5 lg:grid-cols-[18rem_1fr]">
        <Panel title="Versi config" description={`${daftar.length} versi tersimpan.`} aside={<Settings2 size={18} className="text-slate-400" />}>
          <div className="space-y-2">
            {daftar.map((v) => (
              <button
                key={v.id}
                type="button"
                onClick={() => setDipilih(v.id)}
                className={`block w-full rounded-lg border p-3 text-left transition ${
                  dipilih === v.id ? 'border-blue-400 bg-blue-50' : 'border-slate-200 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center justify-between">
                  <strong className="text-sm text-slate-900">Versi {v.version}</strong>
                  {v.is_active && <Badge tone="green">aktif</Badge>}
                </div>
                <span className="block text-sm text-slate-600">{v.name}</span>
                <small className="text-xs text-slate-400">{formatTanggal(v.created_at)}</small>
              </button>
            ))}
          </div>
          {sedangAktif && (
            <div className="mt-4 flex items-start gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
              <ShieldCheck size={16} className="mt-0.5 shrink-0" />
              <span>
                Job baru memakai config versi <strong>{sedangAktif.version}</strong>. Job lama tetap memakai snapshot masing-masing.
              </span>
            </div>
          )}
        </Panel>

        <Panel
          title={d ? `Versi ${d.version} — ${d.name}` : 'Editor config'}
          description="Parameter dibaca mesin QGIS dari snapshot JSON. Edit dengan hati-hati."
          aside={
            d && !d.is_active && isAdmin && (
              <Button kind="secondary" small onClick={() => onAktifkan(d.id)}>
                <ShieldCheck size={14} /> Aktifkan versi ini
              </Button>
            )
          }
        >
          {detail.loading && <Spinner label="Memuat detail config..." />}
          {detail.error && <ErrorBanner message={pesanError(detail.error, 'Config tidak dapat dimuat.')} />}

          {d && (
            <div className="space-y-4">
              <div className="rounded-lg bg-slate-50 p-3">
                <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-700">
                  <SlidersHorizontal size={16} /> Parameter kunci
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  {PARAMETER_KUNCI.map((p) => (
                    <div key={p.label} className="flex items-baseline justify-between gap-2 rounded-md bg-white px-3 py-2 text-sm ring-1 ring-slate-100">
                      <span className="text-slate-500">{p.label}</span>
                      <strong className="text-slate-900">
                        {tampilNilai(bacaPathPertama(d.config, p.paths))} <small className="font-normal text-slate-400">{p.hint}</small>
                      </strong>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-sm font-medium text-slate-700">JSON config</span>
                <Badge tone={terurai ? 'green' : 'red'}>{terurai ? 'JSON valid' : 'JSON tidak valid'}</Badge>
              </div>
              <textarea
                className={`${INPUT_CLASS} h-96 font-mono !text-xs`}
                value={editor}
                onChange={(e) => setEditor(e.target.value)}
                spellCheck={false}
                readOnly={!isAdmin}
                aria-label="JSON config"
              />

              {isAdmin && (
                <div className="space-y-3">
                  <Field label="Nama versi baru">
                    <input className={INPUT_CLASS} value={nama} onChange={(e) => setNama(e.target.value)} maxLength={255} placeholder="Contoh: Penyesuaian ambang Baros" />
                  </Field>
                  <label className="flex items-start gap-2.5 text-sm">
                    <input type="checkbox" className="mt-1" checked={aktifkan} onChange={(e) => setAktifkan(e.target.checked)} />
                    <span>
                      <strong className="block text-slate-800">Aktifkan setelah disimpan</strong>
                      <small className="text-xs text-slate-500">Versi aktif dipakai untuk job baru.</small>
                    </span>
                  </label>
                  <Button onClick={onSimpan} disabled={menyimpan || !terurai}>
                    <Save size={16} /> {menyimpan ? 'Menyimpan...' : 'Simpan sebagai versi baru'}
                  </Button>
                </div>
              )}
            </div>
          )}
        </Panel>
      </div>
    </div>
  )
}

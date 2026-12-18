import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { AlertCircle, ArrowLeft, ChevronDown, ChevronUp, CircleSlash, Database, GitBranch, Layers3, Play, Save, ShieldCheck } from 'lucide-react'
import { api } from '../api.js'
import { useAsync } from '../hooks.js'
import { CHECKS, LAYER_ROLES, PARADIGMA_PATH, ROLE_BY_KEY, suggestFieldMapping, suggestLayerRoles } from '../constants.js'
import { angka, formatBytes, pesanError } from '../util.js'
import {
  Button, CheckCode, DatasetStatusBadge, ErrorBanner, Field, INPUT_CLASS, Notice, PageHeader, Panel, Spinner, Stat,
} from '../ui.jsx'

const SEMUA_CEK = CHECKS.map((c) => c.code)

// Urutan tampil layer: mengikuti urutan LAYER_ROLES (Persil, Batas Administrasi, Tutupan Lahan Utama,
// Tutupan Lahan Sekunder, Tutupan Lahan Sekunder (Polyline), Kawasan Hutan, Indikasi Batas, ...).
// Layer tanpa role tersimpan ditaruh paling akhir dengan urutan aslinya.
const URUTAN_ROLE = Object.fromEntries(LAYER_ROLES.map((r, i) => [r.key, i]))
const urutRole = (role) => (role && role in URUTAN_ROLE ? URUTAN_ROLE[role] : LAYER_ROLES.length)

export default function DatasetPage() {
  const { datasetId = '' } = useParams()
  const navigate = useNavigate()
  const dataset = useAsync(() => api.ambilDataset(datasetId), [datasetId])

  const [roleDraft, setRoleDraft] = useState({})
  const [mappingDraft, setMappingDraft] = useState({})
  const [cekTerpilih, setCekTerpilih] = useState(SEMUA_CEK)
  const [validasi, setValidasi] = useState(null)
  const [sibuk, setSibuk] = useState(null) // null | 'validate' | 'create' | id layer
  const [error, setError] = useState(null)
  const [info, setInfo] = useState(null)
  const [terbuka, setTerbuka] = useState({}) // id layer -> true bila kartunya dibuka (default: semua diminimalkan)
  const [namaJob, setNamaJob] = useState('')
  const [namaOutput, setNamaOutput] = useState('cek_anomali')
  const [pakaiAccFoto, setPakaiAccFoto] = useState(false)
  const revisiAccFoto = useRef(0)
  const roleDraftRef = useRef({}) // penanda: draft awal sudah diisi (tahan terhadap reload dataset)

  const d = dataset.data

  // Isi draft dari server hanya sekali (setelah itu draft milik pengguna, bukan data server).
  // Layer yang belum punya role ditebak dari namanya, lalu mapping field diusulkan dari alias; nilai yang
  // sudah tersimpan di server menang atas tebakan. Semuanya baru tersimpan saat Simpan/Validasi/Buat job.
  useEffect(() => {
    if (!d) return
    if (Object.keys(roleDraftRef.current).length === 0) {
      const tersimpan = d.layers.filter((l) => l.role).map((l) => l.role)
      const tebakan = suggestLayerRoles(d.layers, tersimpan)
      const role = Object.fromEntries(d.layers.map((l) => [l.id, l.role ?? tebakan[l.id] ?? '']))
      const mapping = Object.fromEntries(
        d.layers.map((l) => {
          const simpan = Object.fromEntries(Object.entries(l.field_mapping?.mapping ?? {}).filter(([, v]) => v))
          return [l.id, { ...suggestFieldMapping(role[l.id], l.fields), ...simpan }]
        }),
      )
      roleDraftRef.current = role
      setRoleDraft(role)
      setMappingDraft(mapping)
    }
    setNamaJob((cur) => cur || `${d.name} — pemeriksaan`)
  }, [d])

  // Urut berdasarkan role yang sudah tersimpan di server (bukan draft), supaya kartu tidak
  // loncat posisi saat pengguna baru memilih role di dropdown.
  const layerTerurut = useMemo(
    () =>
      (d?.layers ?? [])
        .map((layer, i) => ({ layer, i }))
        .sort((a, b) => urutRole(a.layer.role) - urutRole(b.layer.role) || a.i - b.i)
        .map((x) => x.layer),
    [d],
  )

  const semuaDiminimalkan = layerTerurut.length > 0 && layerTerurut.every((l) => !terbuka[l.id])
  const toggleLayer = (id) => setTerbuka((cur) => ({ ...cur, [id]: !cur[id] }))
  const setSemuaLayer = (minimalkan) => setTerbuka(Object.fromEntries(layerTerurut.map((l) => [l.id, !minimalkan])))

  const roleTerpakai = useMemo(() => {
    const peta = new Map()
    for (const layer of d?.layers ?? []) {
      const role = roleDraft[layer.id] ?? ''
      if (role) peta.set(role, layer.id)
    }
    return peta
  }, [d, roleDraft])

  async function simpanLayer(layer) {
    const role = roleDraft[layer.id] ?? ''
    if (role !== (layer.role ?? '')) {
      await api.setRoleLayer(datasetId, layer.id, role || null)
    }
    const mapping = mappingDraft[layer.id] ?? {}
    const lama = layer.field_mapping?.mapping ?? {}
    if (role && JSON.stringify(mapping) !== JSON.stringify(lama)) {
      await api.setMappingLayer(datasetId, layer.id, mapping)
    }
  }

  async function onSimpanLayer(layer) {
    if (sibuk !== null) return
    setSibuk(layer.id)
    setError(null)
    setInfo(null)
    try {
      await simpanLayer(layer)
      dataset.reload()
      setInfo(`Layer "${layer.name}" tersimpan.`)
    } catch (err) {
      setError(pesanError(err, 'Gagal menyimpan layer.'))
    } finally {
      setSibuk(null)
    }
  }

  async function jalankanValidasi() {
    const hasil = await api.validasiDataset(datasetId, { useAccFoto: pakaiAccFoto, selectedChecks: cekTerpilih })
    return hasil
  }

  async function onValidasi() {
    if (sibuk !== null) return
    const revisi = revisiAccFoto.current
    setSibuk('validate')
    setError(null)
    setInfo(null)
    try {
      for (const layer of d?.layers ?? []) await simpanLayer(layer)
      dataset.reload()
      const hasil = await jalankanValidasi()
      if (revisi !== revisiAccFoto.current) return
      setValidasi(hasil)
      if (hasil.errors.length === 0) setInfo('Dataset siap dipakai untuk job dengan pemeriksaan terpilih.')
    } catch (err) {
      if (revisi !== revisiAccFoto.current) return
      setError(pesanError(err, 'Validasi gagal.'))
    } finally {
      setSibuk(null)
    }
  }

  async function onBuatJob() {
    if (sibuk !== null || !d) return
    if (cekTerpilih.length === 0) {
      setError('Pilih minimal satu pemeriksaan.')
      return
    }
    const revisi = revisiAccFoto.current
    setSibuk('create')
    setError(null)
    setInfo(null)
    try {
      for (const layer of d.layers) await simpanLayer(layer)
      dataset.reload()
      const hasil = await jalankanValidasi()
      if (revisi !== revisiAccFoto.current) return
      setValidasi(hasil)
      if (hasil.errors.length > 0) {
        setError('Perbaiki kesiapan dataset terlebih dahulu. Lihat daftar error di panel validasi.')
        return
      }
      const job = await api.buatJob({
        project_id: d.project_id,
        dataset_id: d.id,
        name: namaJob.trim() || `${d.name} — pemeriksaan`,
        selected_checks: cekTerpilih,
        use_acc_foto: pakaiAccFoto,
        output_name: namaOutput.trim() || 'cek_anomali',
      })
      await api.mulaiJob(job.id)
      navigate(`${PARADIGMA_PATH}/job/${job.id}`)
    } catch (err) {
      setError(pesanError(err, 'Gagal membuat job.'))
    } finally {
      setSibuk(null)
    }
  }

  if (dataset.loading) return <Spinner label="Memuat dataset..." />
  if (dataset.error || !d) return <ErrorBanner message="Dataset tidak ditemukan atau Anda tidak memiliki akses." />

  const layerAccFoto = d.layers.find((l) => roleDraft[l.id] === 'grid_acc_foto')
  const fieldAccFoto = layerAccFoto ? mappingDraft[layerAccFoto.id]?.akurasi : undefined
  const accFotoSiap = Boolean(fieldAccFoto && layerAccFoto?.fields.some((f) => f.name === fieldAccFoto))

  return (
    <div className="space-y-5">
      <Link to={`${PARADIGMA_PATH}/proyek/${d.project_id}`} className="inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-800">
        <ArrowLeft size={16} /> Kembali ke project
      </Link>

      <PageHeader eyebrow="Dataset" title={d.name} description={d.description || d.original_filename} actions={<DatasetStatusBadge status={d.status} />} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Layer" value={d.layers.length} />
        <Stat label="Total fitur" value={angka(d.feature_count)} />
        <Stat label="CRS" value={d.crs ?? '—'} />
        <Stat label="Ukuran" value={formatBytes(d.file_size)} />
      </div>

      <ErrorBanner message={error} />
      <Notice>{info}</Notice>

      <Panel
        title="Role & field mapping"
        description="Tetapkan peran setiap layer, lalu petakan field sumber ke field yang dibutuhkan mesin anomali."
        aside={
          <Button kind="ghost" small onClick={() => setSemuaLayer(!semuaDiminimalkan)}>
            {semuaDiminimalkan ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
            {semuaDiminimalkan ? 'Perluas semua' : 'Minimalkan semua'}
          </Button>
        }
      >
        <div className="space-y-3">
          {layerTerurut.map((layer) => {
            const kunciRole = roleDraft[layer.id] ?? ''
            const role = kunciRole ? ROLE_BY_KEY[kunciRole] : undefined
            const mapping = mappingDraft[layer.id] ?? {}
            const layerSibuk = sibuk === layer.id
            const kecil = !terbuka[layer.id]
            return (
              <article
                key={layer.id}
                className={`rounded-lg border p-4 ${role ? 'border-blue-200 bg-blue-50/40' : 'border-slate-200'}`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white text-slate-500 ring-1 ring-slate-200">
                      <Layers3 size={18} />
                    </div>
                    <div className="min-w-0">
                      <strong className="block truncate text-sm text-slate-900">{layer.name}</strong>
                      <div className="flex flex-wrap gap-x-3 text-xs text-slate-500">
                        <span>{layer.geometry_type ?? 'tanpa geometri'}</span>
                        <span>{angka(layer.feature_count)} fitur</span>
                        <span>{layer.crs ?? 'CRS tidak diketahui'}</span>
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      className="rounded-lg p-1.5 text-slate-500 hover:bg-white hover:text-slate-800"
                      onClick={() => toggleLayer(layer.id)}
                      aria-expanded={!kecil}
                      title={kecil ? 'Perluas' : 'Minimalkan'}
                    >
                      {kecil ? <ChevronDown size={16} /> : <ChevronUp size={16} />}
                    </button>
                    <select
                      className={`${INPUT_CLASS} !w-56`}
                      value={kunciRole}
                      disabled={layerSibuk}
                      onChange={(e) => {
                        const nilai = e.target.value
                        setRoleDraft((cur) => ({ ...cur, [layer.id]: nilai }))
                        setMappingDraft((cur) => ({ ...cur, [layer.id]: suggestFieldMapping(nilai, layer.fields) }))
                        setValidasi(null)
                      }}
                    >
                      <option value="">— Tanpa role —</option>
                      {LAYER_ROLES.map((opsi) => {
                        const dipakai = roleTerpakai.get(opsi.key)
                        const nonaktif = Boolean(dipakai && dipakai !== layer.id)
                        return (
                          <option key={opsi.key} value={opsi.key} disabled={nonaktif}>
                            {opsi.label}
                            {nonaktif ? ' (sudah dipakai)' : ''}
                          </option>
                        )
                      })}
                    </select>
                    <Button kind="ghost" small onClick={() => onSimpanLayer(layer)} disabled={sibuk !== null}>
                      <Save size={14} /> {layerSibuk ? 'Menyimpan...' : 'Simpan'}
                    </Button>
                  </div>
                </div>

                {!kecil && (
                  <>
                    {layer.warnings.length > 0 && (
                      <div className="mt-3 space-y-1">
                        {layer.warnings.map((w) => (
                          <span key={w} className="flex items-start gap-1.5 text-xs text-amber-700">
                            <AlertCircle size={14} className="mt-0.5 shrink-0" /> {w}
                          </span>
                        ))}
                      </div>
                    )}

                    {role && role.fieldRoles.length > 0 && (
                      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                        {role.fieldRoles.map((fr) => (
                          <Field key={fr.key} label={fr.label} required={fr.required}>
                            <select
                              className={INPUT_CLASS}
                              value={mapping[fr.key] ?? ''}
                              disabled={layerSibuk}
                              onChange={(e) => {
                                const nilai = e.target.value
                                setMappingDraft((cur) => ({ ...cur, [layer.id]: { ...(cur[layer.id] ?? {}), [fr.key]: nilai } }))
                                setValidasi(null)
                              }}
                            >
                              <option value="">— tidak dipetakan —</option>
                              {layer.fields.map((f) => (
                                <option key={f.name} value={f.name}>
                                  {f.name}
                                  {f.type ? ` (${f.type})` : ''}
                                </option>
                              ))}
                            </select>
                          </Field>
                        ))}
                      </div>
                    )}

                    {role && role.fieldRoles.length === 0 && (
                      <p className="mt-3 flex items-center gap-1.5 text-xs text-slate-600">
                        <GitBranch size={15} /> Layer ini hanya memakai geometri; tidak ada field yang perlu dipetakan.
                      </p>
                    )}
                    {!role && (
                      <p className="mt-3 flex items-center gap-1.5 text-xs text-slate-400">
                        <CircleSlash size={15} /> Layer ini akan diabaikan sampai role diberikan.
                      </p>
                    )}
                  </>
                )}
              </article>
            )
          })}
        </div>
      </Panel>

      <div className="grid gap-5 xl:grid-cols-2">
        <Panel title="Validasi kesiapan (Kategori Pengecekan)" description="Pastikan layer wajib dan mapping sudah lengkap.">
          <div className="mb-4 grid gap-2 sm:grid-cols-2">
            {CHECKS.map((cek) => {
              const aktif = cekTerpilih.includes(cek.code)
              return (
                <button
                  key={cek.code}
                  type="button"
                  className={`flex items-start gap-2.5 rounded-lg border p-2.5 text-left transition ${
                    aktif ? 'border-blue-300 bg-blue-50' : 'border-slate-200 opacity-60 hover:opacity-100'
                  }`}
                  onClick={() => {
                    setCekTerpilih((cur) => (cur.includes(cek.code) ? cur.filter((x) => x !== cek.code) : [...cur, cek.code]))
                    setValidasi(null)
                  }}
                >
                  <CheckCode check={cek} />
                  <span className="min-w-0">
                    <strong className="block text-sm text-slate-800">{cek.label}</strong>
                    <small className="block text-xs text-slate-500">{cek.description}</small>
                  </span>
                </button>
              )
            })}
          </div>

          <Button kind="secondary" onClick={onValidasi} disabled={sibuk !== null}>
            <ShieldCheck size={16} /> {sibuk === 'validate' ? 'Memeriksa...' : 'Validasi dataset'}
          </Button>

          {validasi && (
            <div className="mt-4 space-y-2">
              {validasi.errors.length === 0 ? (
                <Notice>Semua layer wajib dan mapping terpenuhi.</Notice>
              ) : (
                <ErrorBanner>
                  <strong>Perlu perbaikan</strong>
                  <ul className="mt-1 list-disc pl-5">
                    {validasi.errors.map((x) => <li key={x}>{x}</li>)}
                  </ul>
                </ErrorBanner>
              )}
              {validasi.warnings.length > 0 && (
                <Notice tone="warning">
                  <strong>Peringatan</strong>
                  <ul className="mt-1 list-disc pl-5">
                    {validasi.warnings.map((x) => <li key={x}>{x}</li>)}
                  </ul>
                </Notice>
              )}
            </div>
          )}
        </Panel>

        <Panel title="Buat job" description="Job akan berhenti di Gate 0 bila ada persil tidak lolos.">
          <div className="space-y-4">
            <Field label="Nama job">
              <input className={INPUT_CLASS} value={namaJob} onChange={(e) => setNamaJob(e.target.value)} maxLength={255} />
            </Field>
            <Field label="Nama output" hint="Dipakai untuk nama GeoPackage hasil.">
              <input
                className={INPUT_CLASS}
                value={namaOutput}
                onChange={(e) => setNamaOutput(e.target.value)}
                pattern="[A-Za-z0-9._\-]+"
                maxLength={120}
              />
            </Field>
            <label className="flex items-start gap-2.5 text-sm">
              <input
                type="checkbox"
                className="mt-1"
                checked={pakaiAccFoto}
                disabled={sibuk === 'create'}
                onChange={(e) => {
                  revisiAccFoto.current += 1
                  setPakaiAccFoto(e.target.checked)
                  setValidasi(null)
                  setInfo(null)
                }}
              />
              <span>
                <strong className="block text-slate-800">Gunakan akurasi foto</strong>
                <small className="text-xs text-slate-500">
                  Memerlukan role Grid Akurasi Foto dan mapping akurasi. Independen dari TT; berlaku juga untuk SU.
                </small>
              </span>
            </label>
            {pakaiAccFoto && !accFotoSiap && (
              <Notice tone="warning">
                {layerAccFoto
                  ? 'Mapping akurasi pada layer Grid Akurasi Foto belum valid. Pilih field sumber yang tersedia.'
                  : 'Tetapkan role Grid Akurasi Foto pada salah satu layer dan petakan field akurasi.'}
              </Notice>
            )}
            <div className="flex items-start gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
              <Database size={16} className="mt-0.5 shrink-0" />
              <span>
                Pemeriksaan terpilih: <strong>{cekTerpilih.length}</strong> dari {CHECKS.length}. Semua layer yang sudah diberi role
                akan disimpan otomatis.
              </span>
            </div>
            <Button onClick={onBuatJob} disabled={sibuk !== null}>
              <Play size={16} /> {sibuk === 'create' ? 'Menyiapkan job...' : 'Buat & jalankan job'}
            </Button>
          </div>
        </Panel>
      </div>
    </div>
  )
}

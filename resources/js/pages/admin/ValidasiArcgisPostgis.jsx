import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { CheckCircle2, ChevronLeft, ChevronRight, FileCheck, History, Loader2, Save, SlidersHorizontal, Trash2, UploadCloud } from 'lucide-react'
import IndikatorLangkah from '../../components/IndikatorLangkah.jsx'
import Slot from '../../components/SlotUnggah.jsx'
import PilihanCari from '../../components/PilihanCari.jsx'
import {
  apiArcgisDataset, apiArcgisSistem, apiArcgisRiwayatList, apiArcgisRiwayatSimpan, apiArcgisRiwayatBuka, apiArcgisRiwayatHapus,
} from '../../api/client.js'
import { formatNumber } from '../../utils/format.js'
import { JENIS, bandingkan, tebakPasangan, arcNonBidang } from '../../modules/arcgis/hitung.js'
import { bacaBerkas, dariTabelProject, FIELD_PROJECT } from '../../modules/arcgis/berkas.js'
import { Kartu, RingkasanProses, HasilKesesuaian, HasilKlasifikasi } from '../../modules/arcgis/HasilArcgis.jsx'
import RiwayatArcgis from '../../modules/arcgis/RiwayatArcgis.jsx'
import { bangunSnapshot, ringkasanHasil, pulihkanSnapshot, kompres } from '../../modules/arcgis/snapshot.js'

/**
 * Validasi dengan hasil ArcGIS — disejajarkan dengan prototipe v7 (Metode 1):
 *  Pilih Metode → Upload & Konfigurasi → Proses → Hasil (Kesesuaian ArcGIS | Klasifikasi penanganan).
 *
 *  (1) Berkas anomali sebelum cleansing (data dasar): project di sistem ATAU berkas .gpkg / .zip shapefile.
 *  (2) Berkas hasil validasi ArcGIS (kolom v_): .gpkg / .zip shapefile.
 * Kolom sistem di (1) dipasangkan dengan kolom v_ di (2) per jenis anomali; persil dicocokkan lewat
 * KODEWILAYA+NIB (cadangan ID) dan seluruh populasi dibandingkan di browser. Shapefile dibaca di browser,
 * GeoPackage dibaca atributnya oleh server (tanpa disimpan), project diambil sebagai tabel persil dari server.
 */

const LANGKAH = ['Pilih Metode', 'Upload & Konfigurasi', 'Proses', 'Hasil']
const JUDUL_LANGKAH = {
  konfigurasi: 'Upload & Konfigurasi',
  proses: 'Proses',
  hasil: 'Hasil – Kesesuaian dengan ArcGIS',
}
const ACCEPT = '.gpkg,.zip,.shp,.shx,.dbf,.prj,.cpg'

function KotakBerkas({ ds, membaca, err, onFiles, keterangan, disabled }) {
  return (
    <>
      <label
        className={`block border-2 border-dashed rounded-xl px-5 py-6 text-center cursor-pointer transition-colors ${ds ? 'border-blue-300 bg-blue-50/40 hover:border-blue-500' : 'border-slate-300 bg-slate-50 hover:border-blue-500 hover:bg-blue-50/30'} ${disabled ? 'opacity-60 pointer-events-none' : ''}`}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => { e.preventDefault(); if (!disabled) onFiles(e.dataTransfer.files) }}
      >
        <input type="file" multiple accept={ACCEPT} className="hidden" disabled={disabled} onChange={(e) => { onFiles(e.target.files); e.target.value = '' }} />
        {membaca ? (
          <span className="inline-flex items-center gap-2 text-sm text-slate-500"><Loader2 size={16} className="animate-spin" /> Membaca berkas… (GeoPackage besar perlu beberapa detik)</span>
        ) : ds ? (
          <div className="flex flex-col items-center gap-1">
            <FileCheck size={22} className="text-blue-600" />
            <p className="font-mono text-sm font-semibold text-slate-800 break-all">{ds.nama}</p>
            <p className="text-xs text-slate-600">{formatNumber(ds.rows.length)} bidang{ds.layer ? ` · layer ${ds.layer}` : ''}{ds.crs ? ` · ${ds.crs}` : ''}</p>
            <p className="text-[11px] text-slate-400">dibaca {ds.detik.toFixed(1).replace('.', ',')} dtk · klik atau tarik berkas lain untuk mengganti</p>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-1">
            <UploadCloud size={24} className="text-slate-400" />
            <p className="text-sm font-bold text-slate-900">Pilih atau tarik berkas</p>
            <p className="text-[13px] text-slate-500">.gpkg, atau .zip shapefile</p>
          </div>
        )}
      </label>
      {keterangan && <p className="text-[11px] text-slate-400">{keterangan}</p>}
      {err && <p className="text-xs text-red-600">{err}</p>}
    </>
  )
}

function PilihLayer({ ds, onPilih }) {
  if (!ds || ds.layers.length <= 1) return null
  return (
    <div className="block">
      <span className="text-xs font-medium text-slate-600">Layer</span>
      <PilihanCari
        value={ds.layer} onChange={onPilih} className="mt-1 w-full h-10 text-sm"
        options={ds.layers.map((l) => ({ value: l.nama, label: `${l.nama} (${formatNumber(l.n)})` }))}
      />
    </div>
  )
}

export default function ValidasiArcgisPostgis() {
  const navigate = useNavigate()
  const [langkah, setLangkah] = useState('konfigurasi') // konfigurasi | proses | hasil
  const [tab, setTab] = useState('kesesuaian') // kesesuaian | klasifikasi

  // Slot (1): project di sistem atau berkas unggahan
  const [modeSistem, setModeSistem] = useState('project') // project | unggah
  const [datasets, setDatasets] = useState([])
  const [muatDataset, setMuatDataset] = useState(true)
  const [kode, setKode] = useState('')
  const [sumber, setSumber] = useState('sebelum')
  const [ds1, setDs1] = useState(null)
  const [mem1, setMem1] = useState(false)
  const [err1, setErr1] = useState('')

  // Slot (2): berkas hasil ArcGIS
  const [ds3, setDs3] = useState(null)
  const [mem3, setMem3] = useState(false)
  const [err3, setErr3] = useState('')

  // Pasangan kolom (otomatis, bisa diubah manual) dan hasil
  const [manual, setManual] = useState({}) // jenis -> { sys, arc }
  const [proses, setProses] = useState(false)
  const [errProses, setErrProses] = useState('')
  const [hasil, setHasil] = useState(null)
  const [d1, setD1] = useState(null) // berkas (1) yang dipakai perhitungan terakhir
  const [pasanganDipakai, setPasanganDipakai] = useState(null)
  const [d3, setD3] = useState(null) // berkas (2) yang dipakai perhitungan terakhir (atau hasil snapshot riwayat)
  const [sistemLabel, setSistemLabel] = useState('')

  // Riwayat: simpan / buka / hapus
  const [riwayat, setRiwayat] = useState([])
  const [muatRiwayat, setMuatRiwayat] = useState(true)
  const [errRiwayat, setErrRiwayat] = useState('')
  const [judul, setJudul] = useState('')
  const [menyimpan, setMenyimpan] = useState(false)
  const [errSimpan, setErrSimpan] = useState('')
  const [asal, setAsal] = useState(null) // { mode_sumber, dataset_kode, sumber } hasil yang sedang tampil
  const [tersimpan, setTersimpan] = useState(null) // meta riwayat yang sedang tampil (sudah tersimpan)
  const [bukaId, setBukaId] = useState(null)
  const [hapusId, setHapusId] = useState(null)

  const muatDaftarRiwayat = () => {
    setMuatRiwayat(true)
    setErrRiwayat('')
    apiArcgisRiwayatList()
      .then(setRiwayat)
      .catch((e) => { setRiwayat([]); setErrRiwayat(e?.response?.data?.message || 'Riwayat tidak dapat dimuat.') })
      .finally(() => setMuatRiwayat(false))
  }
  useEffect(muatDaftarRiwayat, [])

  useEffect(() => {
    apiArcgisDataset()
      .then((d) => {
        setDatasets(d)
        if (!d.length) setModeSistem('unggah') // project TIDAK dipilih otomatis: pengguna memilih sendiri
      })
      .catch(() => { setDatasets([]); setModeSistem('unggah') })
      .finally(() => setMuatDataset(false))
  }, [])

  const dataset = datasets.find((d) => d.kode === kode)
  const hapusHasil = () => { setHasil(null); setD1(null); setD3(null); setTersimpan(null); setErrSimpan('') }
  const pilihDataset = (k) => {
    setKode(k)
    const d = datasets.find((x) => x.kode === k)
    if (d) setSumber(d.total_sebelum > 0 ? 'sebelum' : 'cleansing')
    hapusHasil()
  }

  const muat = async (slot, files, layer) => {
    if (!files || !files.length) return
    const [setDs, setMem, setErr] = slot === 1 ? [setDs1, setMem1, setErr1] : [setDs3, setMem3, setErr3]
    setMem(true)
    setErr('')
    try {
      setDs(await bacaBerkas(files, layer))
      setManual({})
      hapusHasil()
    } catch (e) {
      setErr(`Berkas tidak dapat dibaca: ${e?.response?.data?.message || e?.message || e}`)
      if (!layer) setDs(null)
    } finally {
      setMem(false)
    }
  }

  // Kolom berkas (1): project = kolom tetap, unggah = kolom berkas.
  const fields1 = modeSistem === 'project' ? FIELD_PROJECT : ds1?.fields
  const auto = useMemo(() => (fields1 && ds3 ? tebakPasangan(fields1, ds3.fields) : null), [fields1, ds3])
  const pasangan = useMemo(() => {
    if (!auto) return {}
    return Object.fromEntries(JENIS.map(([j]) => [j, manual[j] || auto[j]]))
  }, [auto, manual])

  const ubahPasangan = (j, sisi, v) => {
    setManual((m) => ({ ...m, [j]: { ...(m[j] || auto[j]), [sisi]: v } }))
    hapusHasil()
  }

  const sistemSiap = modeSistem === 'unggah' ? Boolean(ds1) : Boolean(kode)
  const adaPasangan = JENIS.some(([j]) => pasangan[j]?.sys && pasangan[j]?.arc)
  const siap = sistemSiap && Boolean(ds3) && adaPasangan
  const alasan = !sistemSiap ? (modeSistem === 'unggah' ? 'Unggah berkas anomali sebelum cleansing (1)' : 'Pilih project untuk berkas (1)')
    : !ds3 ? 'Unggah berkas hasil validasi ArcGIS (2)'
      : !adaPasangan ? 'Pasangkan minimal satu kolom sistem dengan kolom ArcGIS' : ''

  const jalankan = async () => {
    setProses(true)
    setErrProses('')
    try {
      const berkas1 = modeSistem === 'unggah' ? ds1 : dariTabelProject(await apiArcgisSistem(kode, sumber))
      setD1(berkas1)
      setD3(ds3)
      setPasanganDipakai(pasangan)
      setAsal({ mode_sumber: modeSistem, dataset_kode: modeSistem === 'project' ? kode : '', sumber: modeSistem === 'project' ? sumber : '' })
      setSistemLabel(modeSistem === 'unggah' ? 'berkas unggahan' : `project, ${sumber === 'cleansing' ? 'data cleansing' : 'data sebelum cleansing'}`)
      setHasil(bandingkan(berkas1, ds3, pasangan))
      setTersimpan(null)
      setErrSimpan('')
      setJudul('')
      setTab('kesesuaian')
      setLangkah('proses')
    } catch (e) {
      setErrProses(e?.response?.data?.message || e?.message || 'Gagal membandingkan berkas.')
    } finally {
      setProses(false)
    }
  }

  const sama = Boolean(d1 && d3 && d1.nama === d3.nama)
  const arc = useMemo(() => (hasil && d1 && d3 ? arcNonBidang(d1, d3, pasanganDipakai) : null), [hasil, d1, d3, pasanganDipakai])

  // Simpan hasil yang sedang tampil ke riwayat (snapshot berkas (1) dan (2), kolom yang dipakai saja).
  const simpan = async () => {
    setMenyimpan(true)
    setErrSimpan('')
    try {
      const blob = await kompres(bangunSnapshot(d1, d3, pasanganDipakai))
      const meta = await apiArcgisRiwayatSimpan({
        judul: judul.trim(),
        mode_sumber: asal?.mode_sumber || 'unggah',
        dataset_kode: asal?.dataset_kode || '',
        sumber: asal?.sumber || '',
        nama_berkas_1: d1.nama,
        nama_berkas_2: d3.nama,
        jumlah_persil_1: d1.rows.length,
        jumlah_persil_2: d3.rows.length,
        pasang: hasil.pasang,
        ringkasan: ringkasanHasil(hasil),
        pasangan: pasanganDipakai,
      }, blob)
      setTersimpan(meta)
      muatDaftarRiwayat()
    } catch (e) {
      setErrSimpan(e?.response?.data?.message || e?.message || 'Gagal menyimpan hasil.')
    } finally {
      setMenyimpan(false)
    }
  }

  // Buka lagi hasil yang tersimpan: snapshot dipulihkan, perbandingan dihitung ulang dengan kode yang sama.
  const bukaRiwayat = async (id) => {
    setBukaId(id)
    setErrRiwayat('')
    try {
      const { meta, snapshot } = await apiArcgisRiwayatBuka(id)
      const p = pulihkanSnapshot(snapshot)
      setD1(p.d1)
      setD3(p.d3)
      setPasanganDipakai(p.pasangan)
      setHasil(p.hasil)
      setAsal({ mode_sumber: meta.mode_sumber, dataset_kode: meta.dataset_kode || '', sumber: meta.sumber || '' })
      setSistemLabel(meta.mode_sumber === 'unggah' ? 'berkas unggahan' : `project, ${meta.sumber === 'cleansing' ? 'data cleansing' : 'data sebelum cleansing'}`)
      setTersimpan(meta)
      setErrSimpan('')
      setTab('kesesuaian')
      setLangkah('hasil')
    } catch (e) {
      setErrRiwayat(`Riwayat tidak dapat dibuka: ${e?.response?.data?.message || e?.message || e}`)
    } finally {
      setBukaId(null)
    }
  }

  const hapusRiwayat = async (r) => {
    if (!window.confirm(`Hapus riwayat "${r.judul}"? Snapshot datanya ikut terhapus dan tidak bisa dikembalikan.`)) return
    setHapusId(r.id)
    setErrRiwayat('')
    try {
      await apiArcgisRiwayatHapus(r.id)
      setRiwayat((x) => x.filter((i) => i.id !== r.id))
      if (tersimpan?.id === r.id) setTersimpan(null)
    } catch (e) {
      setErrRiwayat(`Riwayat tidak dapat dihapus: ${e?.response?.data?.message || e?.message || e}`)
    } finally {
      setHapusId(null)
    }
  }
  const aktif = langkah === 'konfigurasi' ? 2 : langkah === 'proses' ? 3 : 4
  const tombolTab = (k, teks) => (
    <button
      type="button" onClick={() => setTab(k)}
      className={`px-4 py-2 text-sm font-medium rounded-lg border ${tab === k ? 'bg-blue-600 border-blue-600 text-white' : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'}`}
    >
      {teks}
    </button>
  )

  return (
    <main className="flex-1 p-4 sm:p-6 space-y-4">
      <div>
        <p className="text-xs font-semibold text-blue-600 uppercase tracking-wide">Validasi dengan hasil ArcGIS</p>
        <h1 className="font-bold text-slate-800 text-2xl mt-0.5">{langkah === 'hasil' && tab === 'klasifikasi' ? 'Hasil – Klasifikasi Penanganan' : JUDUL_LANGKAH[langkah]}</h1>
      </div>

      <IndikatorLangkah langkahAktif={aktif} daftar={LANGKAH} />

      {/* ------------------------------------------------------------ Upload & Konfigurasi */}
      {langkah === 'konfigurasi' && (
        <>
          <div className="flex items-center justify-between gap-3">
            <span className="text-[13px] text-slate-500">Validasi dengan hasil ArcGIS · berkas (1) dibandingkan dengan berkas (2), seluruh populasi</span>
            <button onClick={() => navigate('/admin/validator')} className="text-sm font-medium text-blue-600 hover:text-blue-700 hover:underline">
              Ganti metode validasi
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Slot
              no={1}
              judul="Berkas anomali sebelum cleansing"
              sub="Data dasar (base)"
              isi={modeSistem === 'unggah' ? Boolean(ds1) : Boolean(dataset)}
              pakai="Validasi ArcGIS, Klasifikasi penanganan"
            >
              <div className="flex w-full rounded-lg bg-slate-100 p-0.5 text-xs font-medium" role="group" aria-label="Asal berkas anomali sebelum cleansing">
                {[['project', 'Project di sistem'], ['unggah', 'Unggah berkas']].map(([k, l]) => (
                  <button
                    key={k} type="button"
                    onClick={() => { setModeSistem(k); setManual({}); hapusHasil() }}
                    className={`flex-1 px-3 py-2 rounded-md transition-colors ${modeSistem === k ? 'bg-white text-blue-700 shadow-sm font-semibold' : 'text-slate-500 hover:text-slate-700'}`}
                  >
                    {l}
                  </button>
                ))}
              </div>

              {modeSistem === 'project' && (
                <>
                  <div className="block">
                    <span className="text-xs font-medium text-slate-600">Project{datasets.length > 0 && <span className="text-slate-400 font-normal"> · {formatNumber(datasets.length)} tersedia</span>}</span>
                    <PilihanCari
                      value={kode} onChange={pilihDataset}
                      disabled={muatDataset || !datasets.length}
                      className="mt-1 w-full h-10 text-sm"
                      placeholder={muatDataset ? 'Memuat project…' : !datasets.length ? 'Belum ada project dengan data bidang' : 'Pilih Data Sebelum Cleansing'}
                      options={datasets.map((d) => ({ value: d.kode, label: d.nama }))}
                    />
                  </div>
                </>
              )}

              {modeSistem === 'unggah' && (
                <>
                  <KotakBerkas
                    ds={ds1} membaca={mem1} err={err1} disabled={proses}
                    onFiles={(f) => muat(1, f)}
                    keterangan="Berkas dengan kolom sistem (OVERLAPGAP, BATAS_ADM, LUAS_SU, dst.). GeoPackage dibaca atributnya oleh server dan tidak disimpan; shapefile dibaca di browser."
                  />
                  <PilihLayer ds={ds1} onPilih={(l) => muat(1, ds1.files, l)} />
                </>
              )}
            </Slot>

            <Slot
              no={2}
              judul="Berkas hasil validasi ArcGIS"
              sub="ArcGIS Pro, kolom v_"
              isi={Boolean(ds3)}
              pakai="Validasi ArcGIS"
            >
              <KotakBerkas
                ds={ds3} membaca={mem3} err={err3} disabled={proses}
                onFiles={(f) => muat(3, f)}
                keterangan="Berkas dengan kolom berawalan v_ (v_BATAS_ADM, v_LUAS_SU, dst.)."
              />
              <PilihLayer ds={ds3} onPilih={(l) => muat(3, ds3.files, l)} />
            </Slot>
          </div>

          {sistemSiap && fields1 && ds3 && (
            <Kartu
              judul="Pasangan kolom sistem ↔ ArcGIS"
              tip="Dikenali otomatis: kolom sistem di berkas (1), kolom ArcGIS berawalan v_ di berkas (2). Bila kolom v_ untuk suatu jenis muncul di berkas baru, otomatis terpasang. Bisa diubah manual."
            >
              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 text-slate-500">
                    <tr><th className="text-left px-3 py-2">Jenis anomali</th><th className="text-left px-3 py-2">Kolom sistem (berkas 1)</th><th className="text-left px-3 py-2">Kolom ArcGIS (berkas 2)</th><th /></tr>
                  </thead>
                  <tbody>
                    {JENIS.map(([j, l]) => {
                      const m = pasangan[j] || {}
                      const opsi = (fields, v, onChange) => (
                        <PilihanCari
                          value={v || ''} onChange={onChange} kosong="(tidak ada)" lebarPanel={240}
                          options={fields.map((f) => ({ value: f, label: f }))}
                          className="h-8 text-xs min-w-[150px] rounded-md px-2"
                        />
                      )
                      return (
                        <tr key={j} className="border-t border-slate-100">
                          <td className="px-3 py-2 font-semibold text-slate-900">{l}</td>
                          <td className="px-3 py-2">{opsi(fields1, m.sys, (v) => ubahPasangan(j, 'sys', v))}</td>
                          <td className="px-3 py-2">{opsi(ds3.fields, m.arc, (v) => ubahPasangan(j, 'arc', v))}</td>
                          <td className="px-3 py-2">
                            {!m.arc ? <span className="inline-flex px-2 py-0.5 rounded-full text-[11px] font-medium bg-amber-100 text-amber-800">kolom ArcGIS belum tersedia</span>
                              : manual[j] ? (
                                <span className="inline-flex items-center gap-2">
                                  <span className="inline-flex px-2 py-0.5 rounded-full text-[11px] font-medium bg-slate-100 text-slate-600">diatur manual</span>
                                  <button onClick={() => { setManual((x) => { const n = { ...x }; delete n[j]; return n }); hapusHasil() }} className="text-blue-600 hover:underline">otomatis</button>
                                </span>
                              ) : <span className="inline-flex px-2 py-0.5 rounded-full text-[11px] font-medium bg-blue-50 text-blue-700">otomatis</span>}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </Kartu>
          )}

          {errProses && <p className="text-xs text-red-600">{errProses}</p>}
          <div className="flex items-center justify-between gap-3">
            <button onClick={() => navigate('/admin/validator')} className="flex items-center gap-1 text-sm font-medium border border-slate-300 bg-white rounded-lg px-4 py-2.5 text-slate-800 hover:bg-slate-50">
              <ChevronLeft size={15} /> Kembali
            </button>
            <div className="flex items-center gap-3">
              {alasan && <span className="text-xs text-slate-400">{alasan}</span>}
              <button
                onClick={jalankan}
                disabled={!siap || proses || mem1 || mem3}
                className="flex items-center gap-1.5 bg-blue-600 enabled:hover:bg-blue-700 disabled:opacity-45 disabled:cursor-not-allowed text-white text-sm font-semibold rounded-lg px-5 py-2.5"
              >
                {proses && <Loader2 size={15} className="animate-spin" />} {proses ? 'Memproses…' : 'Bandingkan Sekarang'}
              </button>
            </div>
          </div>

          <RiwayatArcgis items={riwayat} memuat={muatRiwayat} error={errRiwayat} aktifId={tersimpan?.id} bukaId={bukaId} hapusId={hapusId} onBuka={bukaRiwayat} onHapus={hapusRiwayat} />
        </>
      )}

      {/* ------------------------------------------------------------ Proses */}
      {langkah === 'proses' && hasil && (
        <>
          <RingkasanProses hasil={hasil} d1={d1} ds3={d3} sistemLabel={sistemLabel} sama={sama} />
          <div className="flex items-center justify-between gap-3">
            <button onClick={() => setLangkah('konfigurasi')} className="flex items-center gap-1 text-sm font-medium border border-slate-300 bg-white rounded-lg px-4 py-2.5 text-slate-800 hover:bg-slate-50"><ChevronLeft size={15} /> Kembali</button>
            <button onClick={() => setLangkah('hasil')} className="flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-lg px-5 py-2.5">Lihat Hasil <ChevronRight size={15} /></button>
          </div>
        </>
      )}

      {/* ------------------------------------------------------------ Hasil */}
      {langkah === 'hasil' && hasil && (
        <>
          {/* Bar simpan / status riwayat */}
          <div className={`rounded-xl border px-4 py-3 flex items-center gap-3 flex-wrap ${tersimpan ? 'border-emerald-200 bg-emerald-50/60' : 'border-slate-200 bg-white shadow-card'}`}>
            {tersimpan ? (
              <>
                <CheckCircle2 size={18} className="text-emerald-600 shrink-0" />
                <div className="min-w-0 mr-auto">
                  <p className="text-sm font-semibold text-slate-900 truncate">{tersimpan.judul}</p>
                  <p className="text-xs text-slate-500">Tersimpan di riwayat{tersimpan.dibuat_pada ? ` · ${new Date(tersimpan.dibuat_pada).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })}` : ''}</p>
                </div>
                <button type="button" onClick={() => setLangkah('konfigurasi')} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-medium hover:bg-slate-50">
                  <History size={13} /> Lihat riwayat
                </button>
                <button type="button" disabled={hapusId === tersimpan.id} onClick={() => hapusRiwayat(tersimpan)} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-200 bg-white text-red-700 text-xs font-medium hover:bg-red-50 disabled:opacity-60">
                  {hapusId === tersimpan.id ? <Loader2 size={13} className="animate-spin" /> : <Trash2 size={13} />} Hapus
                </button>
              </>
            ) : (
              <>
                <Save size={18} className="text-slate-400 shrink-0" />
                <div className="mr-auto">
                  <p className="text-sm font-semibold text-slate-900">Simpan hasil ini</p>
                  <p className="text-xs text-slate-500">Bisa dibuka lagi dari riwayat tanpa mengunggah ulang berkas.</p>
                </div>
                <input
                  value={judul} onChange={(e) => setJudul(e.target.value)} maxLength={150} disabled={menyimpan}
                  placeholder="Judul (opsional)"
                  className="h-9 w-full sm:w-64 text-sm border border-slate-300 rounded-lg px-3 bg-white"
                />
                <button type="button" onClick={simpan} disabled={menyimpan} className="inline-flex items-center gap-1.5 bg-blue-600 enabled:hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold rounded-lg px-4 py-2">
                  {menyimpan ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />} {menyimpan ? 'Menyimpan…' : 'Simpan hasil'}
                </button>
              </>
            )}
            {errSimpan && <p className="basis-full text-xs text-red-600">{errSimpan}</p>}
          </div>

          <div className="flex items-center gap-2">
            {tombolTab('kesesuaian', 'Kesesuaian ArcGIS')}
            {tombolTab('klasifikasi', 'Klasifikasi penanganan')}
          </div>
          {tab === 'kesesuaian'
            ? <HasilKesesuaian hasil={hasil} d1={d1} ds3={d3} sama={sama} namaSistem={d1.nama} />
            : <HasilKlasifikasi d1={d1} arc={arc} namaSistem={d1.nama} />}

          <div className="flex items-center justify-between gap-3 flex-wrap">
            <button onClick={() => setLangkah('proses')} className="flex items-center gap-1 text-sm font-medium border border-slate-300 bg-white rounded-lg px-4 py-2.5 text-slate-800 hover:bg-slate-50"><ChevronLeft size={15} /> Kembali</button>
            <button onClick={() => setLangkah('konfigurasi')} className="flex items-center gap-1.5 text-sm font-medium border border-slate-300 bg-white rounded-lg px-4 py-2.5 text-slate-800 hover:bg-slate-50"><SlidersHorizontal size={15} /> Ubah berkas atau pasangan kolom</button>
          </div>
        </>
      )}
    </main>
  )
}
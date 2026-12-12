import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Database, ShieldCheck, AlertTriangle, ClipboardCheck, Clock, ChevronRight, MapPin } from 'lucide-react'
import Topbar from '../../components/Topbar.jsx'
import StatCard from '../../components/StatCard.jsx'
import DistribusiAnomaliList from '../../components/DistribusiAnomaliList.jsx'
import TrendAnomaliChart from '../../components/TrendAnomaliChart.jsx'
import MapView from '../../components/MapView.jsx'
import UserCheckerCard from '../../components/UserCheckerCard.jsx'
import OverallAccuracyCard from '../../components/OverallAccuracyCard.jsx'
import { apiGet, apiGetPetaLayers, apiGetPetaRingkasanProject } from '../../api/client.js'
import { buildWmsLayerProps } from '../../api/geoserver.js'
import { formatNumber, formatPercent } from '../../utils/format.js'
import { KODE_OVERLAP_GAP_RINCIAN, cqlOverlapGap, labelOverlapGap } from '../../utils/overlapGap.js'
import { useAuth } from '../../auth/AuthContext.jsx'

/** 7 kolom jenis anomali yang tampil di dashboard (tanpa duplikat) — lihat ShpFeature::KOLOM_JENIS_ANOMALI. */
const KOLOM_ANOMALI_DASHBOARD = [
  'anomali_overlap_gap', 'anomali_non_bidang', 'anomali_luar_adm', 'anomali_bidang_tdk_tepat',
  'anomali_luas_tdk_sesuai_su', 'anomali_bentuk_tdk_seragam', 'anomali_luas_tdk_wajar',
]
const CQL_ANOMALI_DASHBOARD = KOLOM_ANOMALI_DASHBOARD.map((k) => `${k} = true`).join(' OR ')

/** Data duplikat (bagian di bawah 7 kategori): kode -> kolom flag di layer + nama untuk label. */
const DUPLIKAT_DASHBOARD = {
  id_duplikat: { kolom: 'anomali_id_duplikat', nama: 'ID Duplikat' },
  nib_duplikat: { kolom: 'anomali_nib_duplikat', nama: 'NIB Duplikat' },
  geometri_duplikat: { kolom: 'anomali_geometri_duplikat', nama: 'Geometri Duplikat' },
}

/**
 * Sumber data Beranda — dropdown di samping dropdown project (lihat Topbar `sumberFilter`):
 *  - 'cleansing' (DEFAULT) = Data Cleansing        -> tabel shp_persil_cleansing
 *  - 'sebelum'             = Data Sebelum Cleansing -> shp_features / shp_features_validasi (data standar)
 * Nilainya dikirim ke backend sebagai query `sumber_data` (/beranda, /peta/layers,
 * /peta/ringkasan-project, /peta/bidang-tingkat).
 */
const SUMBER_DATA_OPTIONS = [
  { value: 'cleansing', label: 'Data Cleansing' },
  { value: 'sebelum', label: 'Data Sebelum Cleansing' },
]

// Zoom pas melihat SATU project (dipilih dari pin/dropdown) — cukup dekat
// supaya bidang tanahnya (raster WMS) terlihat jelas, tanpa perlu mengunduh
// geometry apa pun ke browser (lihat catatan di bawah, effect `focus`).
const ZOOM_FOKUS_PROJECT = 15

/**
 * Merakit CQL_FILTER "dataset_id IN (...)" dari daftar dataset_id yang boleh
 * dilihat user (kantah_scope_dataset_ids, hasil GET /peta/layers) — pola yang
 * SAMA dengan halaman Peta admin (pages/admin/Peta.jsx#cqlScopeKantah).
 * null = admin (tidak dibatasi). Array kosong = kantah ini belum punya
 * project apa pun.
 */
function cqlScopeKantahDari(layers) {
  const ids = layers?.kantah_scope_dataset_ids
  if (!ids) return null
  if (!ids.length) return 'dataset_id IN (-1)'
  return `dataset_id IN (${ids.join(',')})`
}

/** Bounding box gabungan dari titik pusat sekumpulan pin project — dipakai fitBounds peta saat menampilkan "Semua Project" (tanpa geometry detail per bidang). */
function bboxDariPins(pins) {
  const valid = (pins ?? []).filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng))
  if (!valid.length) return null
  const lats = valid.map((p) => p.lat)
  const lngs = valid.map((p) => p.lng)
  return { minx: Math.min(...lngs), maxx: Math.max(...lngs), miny: Math.min(...lats), maxy: Math.max(...lats) }
}

export default function Dashboard() {
  const { user } = useAuth()
  // Baca ?project=<kode> dari URL — dipakai tombol "Buka di Beranda" di
  // halaman Project (lihat resources/js/pages/admin/ImporData.jsx, kolom
  // Aksi) supaya klik dari situ langsung fokus ke project itu di sini,
  // tanpa perlu pilih manual lagi lewat dropdown Topbar.
  const [searchParams, setSearchParams] = useSearchParams()
  const projectKodeDariUrl = searchParams.get('project')

  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)

  // Validator HANYA punya data dari shp_features_validasi (tidak ada Data Cleansing), jadi
  // sumbernya dikunci 'sebelum' dan dropdown sumber disembunyikan. Checker/operator/admin
  // bisa memilih Data Cleansing atau Data Sebelum Cleansing.
  const isValidator = user?.type === 'validator'
  const [sumberPilihan, setSumberData] = useState('cleansing')
  const sumberData = isValidator ? 'sebelum' : sumberPilihan
  const cleansing = sumberData === 'cleansing'

  // Respons /peta/layers diberi tag sumber datanya, dan HANYA dipakai kalau tag-nya sama dengan
  // sumber yang sedang dipilih — supaya sisa respons sumber lama (yang datang telat) tidak
  // sempat menggambar layer yang salah setelah dropdown sumber diganti.
  const [layersMentah, setLayersMentah] = useState(null)
  const layers = layersMentah?._sumber === sumberData ? layersMentah : null
  const [projectPins, setProjectPins] = useState([])
  const [pinsSumber, setPinsSumber] = useState(null)
  const [pinsLoading, setPinsLoading] = useState(true)
  // Pin siap dipakai hanya kalau sudah selesai dimuat UNTUK sumber yang sedang dipilih.
  const pinsSiap = !pinsLoading && pinsSumber === sumberData

  const [selectedProjectId, setSelectedProjectId] = useState('') // '' = Semua Project (seluruh kantah)
  // Kode yang lagi menyaring peta: BISA berisi salah satu dari 7 kode kategori
  // di kartu "Distribusi 7 Kategori Anomali" (lihat AnomaliBarChart), ATAU
  // 'sehat'/'anomali' (dipicu klik StatCard "Bidang Sehat"/"Bidang Anomali" di
  // atas, lihat pilihStatusKartu di bawah) — null = tampilkan semua (gabungan
  // anomali+sehat, tanpa filter). Dipilihnya salah satu di sini ikut menyaring
  // peta lewat CQL_FILTER WMS, BUKAN cuma tampilan kartu/chart-nya saja.
  const [selectedKategoriKode, setSelectedKategoriKode] = useState(null)

  /** Toggle filter dari klik StatCard "Bidang Sehat"/"Bidang Anomali": klik
   *  lagi kartu yang sudah aktif -> kembali ke "tampilkan semua" (null). Klik
   *  kartu yang berbeda (atau salah satu dari 7 kategori sedang aktif) ->
   *  langsung ganti ke status yang baru diklik. */
  function pilihStatusKartu(kode) {
    setSelectedKategoriKode((k) => (k === kode ? null : kode))
  }
  // flyTo ke lokasi satu project begitu dipilih (dari pin ATAU dropdown
  // Topbar) — menggantikan fitBounds berbasis geometry WFS lama, karena
  // sekarang bidang tanahnya digambar GeoServer (WMS), bukan diunduh
  // sebagai GeoJSON ke browser.
  const [focus, setFocus] = useState(null)

  // Ringkasan pin per project — dimuat ulang HANYA saat sumber data diganti (tidak perlu
  // diulang saat kategori anomali dipilih, karena pin cuma titik lokasi project, tidak
  // dipengaruhi kategori). Daftar project di dropdown ikut berubah: sumber Data Cleansing
  // hanya memuat project yang sudah punya data cleansing. `pinsLoading` dipakai untuk
  // placeholder "Memuat peta..." (lihat render di bawah).
  useEffect(() => {
    let mounted = true
    setPinsLoading(true)
    apiGetPetaRingkasanProject(sumberData)
      .then((pins) => { if (mounted) { setProjectPins(pins ?? []); setPinsSumber(sumberData) } })
      .catch(() => { if (mounted) { setProjectPins([]); setPinsSumber(sumberData) } })
      .finally(() => { if (mounted) setPinsLoading(false) })
    return () => { mounted = false }
  }, [sumberData])

  // Project yang dipilih tidak ada di sumber data baru (mis. belum punya data cleansing) -> kembali ke "Semua Project".
  useEffect(() => {
    if (!pinsSiap || !selectedProjectId) return
    if (!projectPins.some((p) => String(p.dataset_id) === String(selectedProjectId))) {
      setSelectedProjectId('')
    }
  }, [pinsSiap, projectPins, selectedProjectId])

  // 'sistematik' / 'non_sistematik' = klik kartu "Anomali Bidang Sistematis / Non Sistematis":
  // juga filter KHUSUS KARTU (bukan salah satu dari 7 kategori SLD), jadi tidak ikut
  // memanggil ulang SLD kategori — cukup CQL_FILTER di bawah (lihat cqlKategoriAnomali).
  const KODE_SIFAT_KARTU = ['sistematik', 'non_sistematik']
  // Rincian overlap-gap (klik nama baris / sel Manual-Otomatis di chevron kategori Overlap-gap):
  // daftar kodenya ada di utils/overlapGap.js (og_*, overlap_*, gap_*). Kode 'overlap_gap' (klik
  // nama baris Overlap-gap = semua) TIDAK ada di daftar itu: ia memakai SLD kategori seperti biasa.
  const KODE_STATUS_KARTU = ['sehat', 'anomali', ...KODE_SIFAT_KARTU, ...KODE_OVERLAP_GAP_RINCIAN]
  const kategoriUntukSld = selectedKategoriKode && !KODE_STATUS_KARTU.includes(selectedKategoriKode)
    ? selectedKategoriKode
    : null

  useEffect(() => {
    let mounted = true
    apiGetPetaLayers(undefined, kategoriUntukSld || undefined, sumberData)
      .then((layersData) => { if (mounted) setLayersMentah({ ...layersData, _sumber: sumberData }) })
      .catch(() => {})
    return () => { mounted = false }
  }, [kategoriUntukSld, sumberData])

  // Begitu daftar pin project sudah dimuat DAN ada ?project=<kode> di URL
  // (datang dari tombol "Buka di Beranda" di halaman Project), langsung
  // pilihkan project itu secara otomatis di dropdown Topbar — lalu bersihkan
  // query param-nya dari URL supaya tidak "nyangkut" kalau user nanti pilih
  // project lain manual atau klik Reset.
  //
  // Karena sumber data default-nya Data Cleansing, project yang belum punya data cleansing tidak
  // ada di daftar pin — dalam kasus itu sumber otomatis dialihkan ke Data Sebelum Cleansing
  // (kode project disimpan di `kodeMenunggu` sampai pin sumber itu selesai dimuat).
  const [kodeMenunggu, setKodeMenunggu] = useState(projectKodeDariUrl)
  useEffect(() => {
    if (projectKodeDariUrl) {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev)
        next.delete('project')
        return next
      }, { replace: true })
    }
  }, [projectKodeDariUrl, setSearchParams])

  useEffect(() => {
    if (!pinsSiap || !kodeMenunggu) return
    const pin = projectPins.find((p) => p.kode === kodeMenunggu)
    if (pin) {
      setSelectedProjectId(String(pin.dataset_id))
      setKodeMenunggu(null)
    } else if (sumberData === 'cleansing') {
      setSumberData('sebelum')
    } else {
      setKodeMenunggu(null)
    }
  }, [pinsSiap, projectPins, kodeMenunggu, sumberData])

  // Ringkasan statistik beranda — dipanggil ulang tiap kali project yang
  // dipilih berubah (dashboard jadi interaktif per project), sesuai
  // isolasi kantah yang sama seperti sebelumnya (lihat BerandaController).
  useEffect(() => {
    let mounted = true
    setLoading(true)
    apiGet('/beranda', { sumber_data: sumberData, ...(selectedProjectId ? { dataset_id: selectedProjectId } : {}) }).then((beranda) => {
      if (!mounted) return
      setData(beranda)
      setLoading(false)
    })
    return () => { mounted = false }
  }, [selectedProjectId, sumberData])

  // Sumber Data Cleansing: SATU layer persil (shp_persil_cleansing) untuk semua tipe user;
  // layer validator, titik & vektor tidak dipakai (backend mengirimnya null). Sumber Data
  // Sebelum Cleansing: perilaku lama (checker/validator sesuai tipe user).
  const geoserverConfig = cleansing ? layers?.geoserver_cleansing : layers?.geoserver
  const tampilkanLayerChecker = cleansing || !user?.type || user.type === 'checker' || user.type === 'operator' || user.type === 'admin'
  const tampilkanLayerValidator = !cleansing && (!user?.type || user.type === 'validator' || user.type === 'admin')
  const geoserverConfigValidasi = tampilkanLayerValidator ? layers?.geoserver_validasi : null

  const cqlProject = useMemo(
    () => (selectedProjectId ? `dataset_id=${Number(selectedProjectId)}` : null),
    [selectedProjectId]
  )

  
  const layersSudahSesuaiKategori = (layers?.kategori_terpilih ?? null) === (kategoriUntukSld ?? null)

  // Kolom boolean scalar (mis. anomali_overlap_gap) dari kode kategori yang
  // dipilih di kartu "Distribusi 7 Kategori Anomali" — sumbernya SAMA dengan
  // GET /peta/layers (field jenis_anomali[].kolom), dipakai juga di
  // pages/admin/Peta.jsx#cqlJenisAnomali, supaya tidak dobel logika.
  // Kasus 'sehat'/'anomali' (dipicu StatCard di atas, lihat pilihStatusKartu)
  // ditangani terpisah: filter berdasarkan `status_anomali` (pola sama dengan
  // filterStatusAnomali di pages/admin/ImporData.jsx), BUKAN kolom jenis
  // anomali — keduanya adalah status GABUNGAN, bukan salah satu dari 7
  // kategori spesifik di chart.
  const cqlKategoriAnomali = useMemo(() => {
    if (!selectedKategoriKode || !layersSudahSesuaiKategori) return null
    // Definisi dashboard: anomali = punya minimal satu dari 7 jenis yang tampil (bidang yang
    // HANYA duplikat tidak dihitung) — sama dengan angka di kartu & Total Anomali.
    if (selectedKategoriKode === 'sehat') return `NOT (${CQL_ANOMALI_DASHBOARD})`
    if (selectedKategoriKode === 'anomali') return `(${CQL_ANOMALI_DASHBOARD})`
    // Rincian overlap-gap dibaca dari token di `keterangan` bidang (mis. "overlap:manual;gap:otomatis;
    // sliver:otomatis;"), sama dengan backend ShpFeature::rekapOverlapGapKeterangan. Tiga kelompok
    // berdiri sendiri: overlap-gap (sliver/hole), overlap, gap — lihat utils/overlapGap.js.
    if (KODE_OVERLAP_GAP_RINCIAN.includes(selectedKategoriKode)) {
      return cqlOverlapGap(selectedKategoriKode)
    }
    // Data duplikat (ID / NIB / geometri): disaring lewat kolom flag-nya. Warnanya sendiri
    // (amber / pink / biru) datang dari SLD kategori — AnomaliSldBuilder::WARNA_DUPLIKAT —
    // karena kodenya TIDAK masuk KODE_STATUS_KARTU, jadi layer diminta ulang dengan kategori itu.
    if (DUPLIKAT_DASHBOARD[selectedKategoriKode]) {
      return `${DUPLIKAT_DASHBOARD[selectedKategoriKode].kolom} = true`
    }
    // Sifat bidang tidak tepat dibaca dari kolom `keterangan` (sama dengan backend
    // ShpFeature::rekapSifatBidTdkTepat): kata "sistematik" juga ada di dalam
    // "non-sistematik", dan kalau keduanya ada dihitung non-sistematik.
    if (selectedKategoriKode === 'non_sistematik') {
      return `anomali_bidang_tdk_tepat = true AND keterangan ILIKE '%non%sistematik%'`
    }
    if (selectedKategoriKode === 'sistematik') {
      return `anomali_bidang_tdk_tepat = true AND keterangan ILIKE '%sistematik%' AND NOT (keterangan ILIKE '%non%sistematik%')`
    }
    const kolom = layers?.jenis_anomali?.find((j) => j.kode === selectedKategoriKode)?.kolom
    return kolom ? `${kolom} = true` : null
  }, [selectedKategoriKode, layers, layersSudahSesuaiKategori])

  const cqlGabungan = useMemo(() => {
    const bagian = [cqlScopeKantahDari(layers), cqlProject, cqlKategoriAnomali].filter(Boolean)
    return bagian.length ? bagian.map((b) => `(${b})`).join(' AND ') : null
  }, [layers, cqlProject, cqlKategoriAnomali])

  const wmsConfig = useMemo(
    () => (tampilkanLayerChecker ? buildWmsLayerProps(geoserverConfig, { cqlFilter: cqlGabungan }) : null),
    [tampilkanLayerChecker, geoserverConfig, cqlGabungan]
  )

  const wmsConfigValidasi = useMemo(
    () => (geoserverConfigValidasi ? buildWmsLayerProps(geoserverConfigValidasi, { cqlFilter: cqlGabungan }) : null),
    [geoserverConfigValidasi, cqlGabungan]
  )

  // Layer titik pendukung (overlap/gap, tabel shp_titik) — filternya TERPISAH
  // dari cqlGabungan (shp_titik tidak punya kolom kategori anomali): hanya
  // isolasi kantah + project terpilih + tipe_data sesuai hak user.
  const geoserverConfigTitik = layers?.geoserver_titik ?? null
  const wmsConfigTitik = useMemo(() => {
    if (!geoserverConfigTitik) return null
    const tipe = geoserverConfigTitik.tipe_data_diizinkan ?? []
    const bagian = [
      cqlScopeKantahDari(layers),
      cqlProject,
      tipe.length ? `tipe_data IN (${tipe.map((t) => `'${t}'`).join(',')})` : null,
    ].filter(Boolean)
    const cql = bagian.length ? bagian.map((b) => `(${b})`).join(' AND ') : null
    return buildWmsLayerProps(geoserverConfigTitik, { cqlFilter: cql })
  }, [geoserverConfigTitik, layers, cqlProject])

  // Layer vektor pendukung (garis, tabel shp_vektor) — filternya SAMA polanya dengan
  // titik: isolasi kantah + project terpilih + tipe_data sesuai hak user.
  const geoserverConfigVektor = layers?.geoserver_vektor ?? null
  const wmsConfigVektor = useMemo(() => {
    if (!geoserverConfigVektor) return null
    const tipe = geoserverConfigVektor.tipe_data_diizinkan ?? []
    const bagian = [
      cqlScopeKantahDari(layers),
      cqlProject,
      tipe.length ? `tipe_data IN (${tipe.map((t) => `'${t}'`).join(',')})` : null,
    ].filter(Boolean)
    const cql = bagian.length ? bagian.map((b) => `(${b})`).join(' AND ') : null
    return buildWmsLayerProps(geoserverConfigVektor, { cqlFilter: cql })
  }, [geoserverConfigVektor, layers, cqlProject])

  // Begitu satu project dipilih (klik pin ATAU dropdown project di Topbar),
  // terbangkan (flyTo) peta ke titik tengah project itu — pengganti
  // fitBounds berbasis geometry WFS lama, karena sekarang tidak ada geometry
  // yang diunduh ke browser sama sekali (murni raster WMS).
  useEffect(() => {
    if (!selectedProjectId) { setFocus(null); return }
    const pin = projectPins.find((p) => String(p.dataset_id) === String(selectedProjectId))
    if (pin?.lat != null && pin?.lng != null) {
      setFocus({ lat: pin.lat, lng: pin.lng, zoom: ZOOM_FOKUS_PROJECT })
    }
  }, [selectedProjectId, projectPins])

  const projectOptions = useMemo(
    () => projectPins.map((p) => ({ value: String(p.dataset_id), label: p.nama })),
    [projectPins]
  )
  const projectTerpilih = projectPins.find((p) => String(p.dataset_id) === String(selectedProjectId))
  const mapBbox = useMemo(
    () => (selectedProjectId ? null : bboxDariPins(projectPins)),
    [selectedProjectId, projectPins]
  )

  if (loading || !data) {
    return (
      <div className="flex-1 flex items-center justify-center text-slate-400 text-sm">Memuat data dashboard...</div>
    )
  }

  const { summary, distribusi_anomali, rekonsiliasi_anomali, rincian_titik, rincian_bidang_tdk_tepat, rincian_duplikat, trend_anomali, checker_info, akurasi } = data

  // Kartu "Anomali Bidang Sistematis / Non Sistematis": dari keterangan bidang tidak
  // tepat (rincian_bidang_tdk_tepat). Ikut berubah sesuai project yang dipilih di
  // atas, karena datanya berasal dari /beranda yang sama dengan kartu lainnya.
  const totalBidTdkTepat = distribusi_anomali?.find((d) => d.kode === 'bidang_tdk_tepat')?.jumlah ?? 0
  const kartuSifat = (kunci) => {
    if (!rincian_bidang_tdk_tepat) return { value: '-', sub: 'Data belum tersedia' }
    const jumlah = rincian_bidang_tdk_tepat[kunci] ?? 0
    return {
      value: formatNumber(jumlah),
      sub: totalBidTdkTepat > 0
        ? `${formatPercent((jumlah / totalBidTdkTepat) * 100)} dari ${formatNumber(totalBidTdkTepat)} bidang tidak tepat`
        : 'Belum ada bidang tidak tepat',
    }
  }
  const kartuSistematis = kartuSifat('sistematik')
  const kartuNonSistematis = kartuSifat('non_sistematik')

  return (
    <>
      <Topbar
        title="GeoDashboard Anomali Bidang Tanah"
        subtitle="Badan Pertanahan Nasional"
        projectFilter={{
          options: projectOptions,
          value: selectedProjectId,
          onChange: setSelectedProjectId,
          loading: !pinsSiap,
        }}
        sumberFilter={isValidator ? undefined : {
          options: SUMBER_DATA_OPTIONS,
          value: sumberData,
          onChange: setSumberData,
        }}
      />

      <main className="flex-1 p-4 sm:p-6 space-y-4">
        {/* Stat cards */}
  <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-3">
    <StatCard
      icon={Database}
      color="blue"
      label="Total Bidang"
      value={formatNumber(summary.total_bidang)}
      sub="100% dari keseluruhan"
    />

    <button
      type="button"
      onClick={() => pilihStatusKartu('sehat')}
      title="Klik untuk hanya menampilkan bidang sehat di peta"
      className={`text-left rounded-2xl transition ${
        selectedKategoriKode === 'sehat' ? 'ring-2 ring-emerald-400 ring-offset-1' : ''
      }`}
    >
      <StatCard
        icon={ShieldCheck}
        color="green"
        label="Bidang Non-Anomali"
        value={formatNumber(summary.bidang_sehat)}
        sub={formatPercent(summary.bidang_sehat_pct)}
      />
    </button>

    <button
      type="button"
      onClick={() => pilihStatusKartu('anomali')}
      title="Klik untuk hanya menampilkan bidang anomali (semua jenis) di peta"
      className={`text-left rounded-2xl transition ${
        selectedKategoriKode === 'anomali' ? 'ring-2 ring-red-400 ring-offset-1' : ''
      }`}
    >
      <StatCard
        icon={AlertTriangle}
        color="red"
        label="Bidang Anomali"
        value={formatNumber(summary.bidang_anomali)}
        sub={formatPercent(summary.bidang_anomali_pct)}
      />
    </button>

    <button
      type="button"
      onClick={() => pilihStatusKartu('sistematik')}
      title="Klik untuk hanya menampilkan bidang tidak tepat sistematis di peta"
      className={`text-left rounded-2xl transition ${
        selectedKategoriKode === 'sistematik' ? 'ring-2 ring-purple-400 ring-offset-1' : ''
      }`}
    >
      <StatCard
        icon={ClipboardCheck}
        color="purple"
        label="Anomali Bidang Sistematis"
        value={kartuSistematis.value}
        sub={kartuSistematis.sub}
      />
    </button>

    <button
      type="button"
      onClick={() => pilihStatusKartu('non_sistematik')}
      title="Klik untuk hanya menampilkan bidang tidak tepat non-sistematis di peta"
      className={`text-left rounded-2xl transition ${
        selectedKategoriKode === 'non_sistematik' ? 'ring-2 ring-slate-400 ring-offset-1' : ''
      }`}
    >
      <StatCard
        icon={Clock}
        color="slate"
        label="Anomali Bidang Non Sistematis"
        value={kartuNonSistematis.value}
        sub={kartuNonSistematis.sub}
      />
    </button>
  </div>

        {/* Map + right column */}
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
          <div className="xl:col-span-2 card p-4 flex flex-col">
            <div className="flex items-center justify-between mb-3">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="font-semibold text-slate-800 text-sm">Peta Sebaran Anomali</h2>
                  {/* Menandai sumber data yang sedang ditampilkan — mengikuti
                      type user yang login (lihat tampilkanLayerChecker/
                      tampilkanLayerValidator di atas), supaya jelas kalau
                      seorang checker/validator memang HANYA melihat data
                      miliknya sendiri, bukan berarti data sisi lain kosong. */}
                  {cleansing && (
                    <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-violet-50 text-violet-700">Data Cleansing</span>
                  )}
                  {!cleansing && (user?.type === 'checker' || user?.type === 'operator') && (
                    <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-blue-50 text-blue-700">Data Checker</span>
                  )}
                  {!cleansing && user?.type === 'validator' && (
                    <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-emerald-50 text-emerald-700">Data Validator</span>
                  )}
                </div>
                <p className="text-[11px] text-slate-400 flex items-center gap-1 mt-0.5">
                  <MapPin size={11} />
                  {projectTerpilih
                    ? `Project: ${projectTerpilih.nama}`
                    : `Seluruh project (${projectPins.length})`}
                  {selectedKategoriKode && (
                    <>
                      {' '}&middot; Kategori: <span className="font-medium text-slate-500">
                        {selectedKategoriKode === 'sehat'
                          ? 'Bidang Non-Anomali'
                          : selectedKategoriKode === 'anomali'
                          ? 'Bidang Anomali'
                          : selectedKategoriKode === 'sistematik'
                          ? 'Anomali Bidang Sistematis'
                          : selectedKategoriKode === 'non_sistematik'
                          ? 'Anomali Bidang Non Sistematis'
                          : KODE_OVERLAP_GAP_RINCIAN.includes(selectedKategoriKode)
                          ? labelOverlapGap(selectedKategoriKode)
                          : DUPLIKAT_DASHBOARD[selectedKategoriKode]
                          ? DUPLIKAT_DASHBOARD[selectedKategoriKode].nama
                          : (distribusi_anomali.find((d) => d.kode === selectedKategoriKode)?.nama ?? selectedKategoriKode)}
                      </span>
                    </>
                  )}
                </p>
              </div>
              <a href="/admin/peta" className="text-xs text-blue-600 font-medium flex items-center gap-0.5 hover:underline shrink-0">
                Buka WebGIS <ChevronRight size={14} />
              </a>
            </div>
            {/* Area peta mengisi sisa tinggi kartu (min 420px) supaya sejajar dengan kolom kanan. */}
            <div className="relative flex-1 min-h-[420px]">
            {!pinsSiap ? (
              <div className="absolute inset-0 flex items-center justify-center text-slate-400 text-xs rounded-xl border border-slate-200">
                Memuat peta…
              </div>
            ) : (
              <div className="absolute inset-0">
              <MapView
                wmsConfig={wmsConfig}
                wmsConfigValidasi={wmsConfigValidasi}
                geoserverConfigForIdentify={geoserverConfig}
                geoserverConfigForIdentifyValidasi={geoserverConfigValidasi}
                wmsConfigTitik={wmsConfigTitik}
                geoserverConfigForIdentifyTitik={geoserverConfigTitik}
                wmsConfigVektor={wmsConfigVektor}
                geoserverConfigForIdentifyVektor={geoserverConfigVektor}
                sumberData={sumberData}
                bbox={mapBbox}
                focus={focus}
                fitToData
                height="100%"
              />
              </div>
            )}
            </div>
          </div>

          <div className="h-full">
            <div className="card p-4 h-full flex flex-col">
              <h2 className="font-semibold text-slate-800 text-sm mb-3">Distribusi Kategori Anomali</h2>
              <DistribusiAnomaliList
                data={distribusi_anomali}
                total={summary.bidang_anomali}
                selectedKode={KODE_SIFAT_KARTU.includes(selectedKategoriKode) ? 'bidang_tdk_tepat' : KODE_OVERLAP_GAP_RINCIAN.includes(selectedKategoriKode) ? 'overlap_gap' : selectedKategoriKode}
                kodeRincian={selectedKategoriKode}
                onPilihRincian={pilihStatusKartu}
                onSelectKode={setSelectedKategoriKode}
                rincianTitik={rincian_titik}
                rincianBidTdkTepat={rincian_bidang_tdk_tepat}
                rincianDuplikat={rincian_duplikat}
                totalBidang={summary.total_bidang}
                rekonsiliasi={rekonsiliasi_anomali}
              />
            </div>
          </div>
        </div>

        {/* Trend + User Checker + Overall Accuracy */}
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-4 items-stretch">
          <div className="lg:col-span-3 card p-4">
            <h2 className="font-semibold text-slate-800 text-sm mb-1">Trend Anomali (6 Bulan Terakhir)</h2>
            <TrendAnomaliChart data={trend_anomali} />
          </div>
          <div className="lg:col-span-1">
            <UserCheckerCard checker={checker_info} subtitle={user?.kantah_nama ?? user?.instansi} />
          </div>
          <div className="lg:col-span-1">
            <OverallAccuracyCard akurasi={akurasi} />
          </div>
        </div>

      </main>
    </>
  )
}
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  UploadCloud, FileArchive, X, Loader2, CheckCircle2, Download,
  Database, AlertTriangle, ShieldCheck, Info, History,
  Tag, Eye, EyeOff, Trash2, Search, AlertCircle, Map as MapIcon, LayoutDashboard,
  ChevronDown, ChevronUp, Table2, Play, Send, Layers,
} from 'lucide-react'
import { formatNumber, formatArea, formatPercent, formatDate } from '../../utils/format.js'
import { JenisAnomaliBadge, StatusAnomaliBadge } from '../../components/Badge.jsx'
import MapView from '../../components/MapView.jsx'
import RincianTitikPerbaikan from '../../components/RincianTitikPerbaikan.jsx'
import MenuAksiDropdown from '../../components/MenuAksiDropdown.jsx'
import RincianSifatBidangTdkTepat from '../../components/RincianSifatBidangTdkTepat.jsx'
import { useAuth } from '../../auth/AuthContext.jsx'
import {
  apiListDataset, apiShowDataset, apiUploadShp, apiDeleteDataset, apiDeleteDatasetBanyak, apiDeleteTitikDataset, apiDeleteVektorDataset, apiDownloadUploadZip, apiDownloadDatasetShp, apiListKantah,
} from '../../api/client.js'
import { buildWmsLayerProps, fetchWfsFeature } from '../../api/geoserver.js'

/** Tujuan pengiriman data. Tambah opsi baru cukup dengan menambah item di array ini. */
const TUJUAN_KIRIM = [
  {
    kode: 'cleansing',
    label: 'Data Cleansing',
    ket: 'Persil (Polygon), titik, dan vektor disimpan terpisah, tidak mengubah Data Sebelum Cleansing project.',
    ikon: Send,
  },
  {
    kode: 'standar',
    label: 'Data Sebelum Cleansing',
    ket: 'Data diproses dan dideteksi anomalinya seperti biasa.',
    ikon: Database,
  },
]

/** Format file yang didukung. Tambah format baru di sini (mis. GeoJSON) saat backend siap. */
const FORMAT_DATA = [
  {
    kode: 'shp',
    label: 'Shapefile (.shp)',
    accept: '.zip',
    petunjuk: 'Format: .zip (berisi .shp/.dbf/.shx/.prj) \u00b7 Maks. 1GB',
  },
  {
    kode: 'gpkg',
    label: 'GeoPackage (.gpkg)',
    accept: '.gpkg,.zip',
    petunjuk: 'Format: .gpkg (atau .zip berisi .gpkg), satu layer per file \u00b7 Maks. 1GB',
  },
]

function downloadBlob(filename, content, type) {
  const blob = content instanceof Blob ? content : new Blob([content], { type })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

function slugify(text) {
  return (text || '')
    .toString()
    .toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'data'
}



/** Menyarankan kode kategori berikutnya dari nama file, mis. cimahi_a, cimahi_b, cimahi_c ... */
function suggestGroupCode(fileName, datasets) {
  if (!fileName) return ''
  const base = slugify(fileName.replace(/\.[^/.]+$/, ''))
  const existing = new Set(datasets.map((d) => d.kode))
  if (!existing.has(base)) return base
  const letters = 'abcdefghijklmnopqrstuvwxyz'
  for (const l of letters) {
    const candidate = `${base}_${l}`
    if (!existing.has(candidate)) return candidate
  }
  return `${base}_${datasets.length + 1}`
}

export default function ImporData() {
  const { user } = useAuth()
  // Tombol "Run" di tabel Kategori Data Tersimpan HANYA untuk akun
  // bertipe checker (lihat User::isChecker() di backend) — validator/admin
  // tidak menjalankan proses ini, jadi tombolnya sengaja tidak dirender
  // sama sekali untuk mereka (bukan cuma dinonaktifkan).
  const bisaRun = user?.type === 'checker'
  // Data Cleansing hanya untuk jalur checker/admin/operator — akun validator hanya Data Sebelum Cleansing
  // (sama dengan pemeriksaan di ImporShpController::store()).
  // Untuk validator, 'standar' tidak disimpan di shp_features melainkan shp_features_validasi
  // (lihat ImporShpController: tipeData 'validator'), jadi keterangannya disesuaikan.
  const tujuanTersedia = TUJUAN_KIRIM
    .filter((t) => t.kode !== 'cleansing' || user?.type !== 'validator')
    .map((t) => (t.kode === 'standar' && user?.type === 'validator'
      ? { ...t, label: 'Data Validator', ket: 'Data diproses dan dideteksi anomalinya seperti biasa.' }
      : t))
  // Layer bidang tanah yang boleh tampil di peta sesuai tipe user: checker hanya
  // layer checker, validator hanya layer validator, admin/tanpa tipe keduanya
  // (sama dengan aturan di Dashboard.jsx & PetaController::layers()).
  const tampilkanLayerChecker = !user?.type || user.type === 'checker' || user.type === 'operator' || user.type === 'admin'
  const tampilkanLayerValidator = !user?.type || user.type === 'validator' || user.type === 'admin'

  const [file, setFile] = useState(null)
  // Tujuan pengiriman data ('standar' -> shp_features, 'cleansing' -> shp_persil_cleansing,
  // dikirim ke backend sebagai field `tujuan`) & format file. Default 'standar' supaya
  // perilaku impor lama tidak berubah kalau user tidak memilih apa pun.
  const [tujuanKirim, setTujuanKirim] = useState('standar')
  // Sumber data yang sedang ditampilkan di "Kategori Data Tersimpan" & panel detail:
  // 'standar' = data SEBELUM cleansing (shp_features), 'cleansing' = shp_persil_cleansing.
  const [sumberData, setSumberData] = useState('standar')
  const [formatData, setFormatData] = useState('shp')
  const formatAktif = FORMAT_DATA.find((f) => f.kode === formatData) ?? FORMAT_DATA[0]
  const [groupCode, setGroupCode] = useState('')
  const [groupCodeTouched, setGroupCodeTouched] = useState(false)
  const [dragOver, setDragOver] = useState(false)

  const [uploadState, setUploadState] = useState('idle') // idle | uploading | error
  const [uploadProgress, setUploadProgress] = useState(0)
  const [uploadError, setUploadError] = useState('')

  const [hasil, setHasil] = useState(null) // { dataset, riwayat_upload, bbox, cql_filter, geoserver, uploadTerbaru? } — TANPA geometry
  const [barisAtribut, setBarisAtribut] = useState([]) // atribut BPN halaman aktif (tabel), diambil terpisah per halaman
  const [loadingBaris, setLoadingBaris] = useState(false)
  const [selected, setSelected] = useState(null)
  const [mapFocus, setMapFocus] = useState(null) // { lat, lng } — dikirim ke MapView saat baris tabel diklik
  const [mapHighlight, setMapHighlight] = useState(null) // GeoJSON Feature (geometry, dari WFS) bidang yang sedang disorot
  const [halaman, setHalaman] = useState(1)
  const [tampilkanRincianAnomali, setTampilkanRincianAnomali] = useState(false) // toggle mata di kartu "Anomali Terdeteksi"
  // Chevron di "Rincian Anomali per Jenis": kategori mana yang rinciannya sedang dibuka
  // ({ overlap_gap: bool, bidang_tdk_tepat: bool }).
  const [bukaRincian, setBukaRincian] = useState({})
  const [tampilkanContohField, setTampilkanContohField] = useState(false) // toggle tabel rincian "Contoh Data yang Benar" di atas panel unggah
  const [filterJenisAnomali, setFilterJenisAnomali] = useState('') // dropdown pencarian anomali di tabel "Daftar Bidang"
  const [filterStatusAnomali, setFilterStatusAnomali] = useState('') // dropdown status anomali ('' | 'sehat' | 'anomali') di tabel "Daftar Bidang"
  const [filterNibInput, setFilterNibInput] = useState('') // nilai mentah kotak pencarian NIB (berubah tiap ketikan)
  const [filterNib, setFilterNib] = useState('') // versi ter-debounce dari filterNibInput — ini yang dikirim ke backend
  const BARIS_PER_HALAMAN = 20

  // Opsi dropdown jenis anomali — kode, labelnya, & nama kolom boolean scalar
  // (dipakai CQL_FILTER WMS di peta) harus sinkron dengan
  // ShpFeature::KOLOM_JENIS_ANOMALI & LABEL_JENIS_ANOMALI di backend.
  const JENIS_ANOMALI_OPTIONS = [
    { kode: 'overlap_gap', label: 'Overlap-gap', kolom: 'anomali_overlap_gap' },
    { kode: 'non_bidang', label: 'Non Bidang', kolom: 'anomali_non_bidang' },
    { kode: 'luar_adm', label: 'Di luar ADM', kolom: 'anomali_luar_adm' },
    { kode: 'bidang_tdk_tepat', label: 'Bidang tidak tepat', kolom: 'anomali_bidang_tdk_tepat' },
    { kode: 'luas_tdk_sesuai_su', label: 'Luas tidak sesuai SU', kolom: 'anomali_luas_tdk_sesuai_su' },
    { kode: 'bentuk_tdk_seragam', label: 'Bentuk bidang tidak seragam', kolom: 'anomali_bentuk_tdk_seragam' },
    { kode: 'luas_tdk_wajar', label: 'Luas bidang tidak wajar', kolom: 'anomali_luas_tdk_wajar' },
    { kode: 'id_duplikat', label: 'ID Persil duplikat', kolom: 'anomali_id_duplikat' },
    { kode: 'nib_duplikat', label: 'NIB duplikat', kolom: 'anomali_nib_duplikat' },
    { kode: 'geometri_duplikat', label: 'Geometri duplikat', kolom: 'anomali_geometri_duplikat' },
  ]

  // Tiga jenis "duplikat" (persil kembar) tidak tampil di dashboard — hanya di sini.
  // Dipakai untuk tombol cepat di atas tabel "Daftar Bidang" & pengelompokan dropdown.
  // Tombol memakai state filterJenisAnomali yang SAMA dengan dropdown, jadi keduanya
  // selalu sinkron dan peta ikut menyorot jenis yang dipilih.
  const KODE_DUPLIKAT = ['id_duplikat', 'nib_duplikat', 'geometri_duplikat']
  const TOMBOL_DUPLIKAT = [
    { kode: 'id_duplikat', label: 'ID Persil', warna: '#F59E0B' },
    { kode: 'nib_duplikat', label: 'NIB', warna: '#EC4899' },
    { kode: 'geometri_duplikat', label: 'Geometri', warna: '#0EA5E9' },
  ]

  const [datasets, setDatasets] = useState([])
  // Khusus admin: kantah pemilik project yang diunggah. Project baru WAJIB punya
  // pemilik (backend menolak tanpa kantah_id untuk admin); user kantah otomatis
  // memakai kantah miliknya sendiri, jadi pilihan ini tidak ditampilkan untuk mereka.
  const adalahAdmin = user?.role === 'admin'
  const [kantahList, setKantahList] = useState([])
  const [kantahId, setKantahId] = useState('')
  useEffect(() => {
    if (!adalahAdmin) return
    apiListKantah().then((d) => setKantahList(d || [])).catch(() => {})
  }, [adalahAdmin])
  const [loadingDatasets, setLoadingDatasets] = useState(true)
  const [errorDaftar, setErrorDaftar] = useState('')
  const [riwayatFilter, setRiwayatFilter] = useState('semua')
  const [riwayatSearch, setRiwayatSearch] = useState('')
  const [filterKantah, setFilterKantah] = useState('semua') // khusus admin: tampilkan/pilih per kantah

  // Status tombol "Run" per baris project (Kategori Data Tersimpan) —
  // 'running' saat diklik (loading), 'done' begitu selesai (tombol jadi
  // hijau). DUMMY sementara: belum ada backend sungguhan untuk proses ini,
  // jadi hanya disimulasikan pakai setTimeout. Nanti kalau backend-nya
  // sudah siap, ganti isi jalankanRun() dengan panggilan API sungguhan
  // (mis. POST /impor/dataset/{kode}/run) tanpa perlu mengubah tombolnya.
  const [runStatus, setRunStatus] = useState({}) // { [datasetId]: 'running' | 'done' }
  const [halamanKategori, setHalamanKategori] = useState(1) // pagination client-side utk tabel "Kategori Data Tersimpan"
  const KATEGORI_PER_HALAMAN = 10
  const fileInputRef = useRef(null)

  const fetchDatasets = async (sumber = sumberData) => {
    setLoadingDatasets(true)
    setErrorDaftar('')
    try {
      const data = await apiListDataset({ sumber })
      setDatasets(data || [])
    } catch (e) {
      setErrorDaftar(
        e?.code === 'ECONNABORTED'
          ? 'Memuat daftar kategori terlalu lama (timeout).'
          : (e?.response?.data?.message || 'Gagal memuat daftar kategori.')
      )
    } finally {
      setLoadingDatasets(false)
    }
  }

  // Muat ulang daftar setiap kali tab sumber data (Sebelum Cleansing / Cleansing) berganti.
  useEffect(() => { fetchDatasets(sumberData) }, [sumberData])

  /** Berpindah tab sumber data: kosongkan panel detail & pilihan supaya tidak tercampur. */
  const gantiSumberData = (sumber) => {
    if (sumber === sumberData) return
    setSumberData(sumber)
    setHasil(null)
    setBarisAtribut([])
    setSelected(null)
    setMapFocus(null)
    setMapHighlight(null)
    setTerpilih([])
    setHalamanKategori(1)
  }

  // Saran otomatis kode kategori dari nama file, selama pengguna belum
  // mengetik manual pada kolom kode kategori.
  useEffect(() => {
    if (groupCodeTouched || !file) return
    setGroupCode(suggestGroupCode(file.name, datasets))
  }, [file, datasets, groupCodeTouched])

  const pickFile = (f) => {
    if (!f) return
    setFile(f)
    setUploadState('idle')
    setUploadError('')
    setHasil(null)
  }

  const reset = () => {
    setFile(null)
    setUploadState('idle')
    setUploadProgress(0)
    setUploadError('')
    setHasil(null)
    setSelected(null)
    setMapFocus(null)
    setHalaman(1)
    setFilterJenisAnomali('')
    setFilterStatusAnomali('')
    setFilterNibInput('')
    setTampilkanRincianAnomali(false)
    setGroupCode('')
    setGroupCodeTouched(false)
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  /** Mengunggah zip SHP ke backend: backend menyimpan zip asli, mengekstrak
   *  geometri+atribut, menjalankan deteksi anomali, lalu menyimpannya di
   *  bawah kategori (dataset) yang dipilih/dibuat. */
  const mulaiUnggah = async () => {
    if (!file) return
    const kode = (groupCode || slugify(file.name)).trim()
    if (!kode) {
      setUploadError('Kode kategori wajib diisi.')
      return
    }
    setUploadState('uploading')
    setUploadProgress(0)
    setUploadError('')

    try {
      const res = await apiUploadShp({ file, kategori: kode, kantahId: adalahAdmin ? kantahId : undefined, tujuan: tujuanKirim }, (evt) => {
        if (evt.total) setUploadProgress(Math.round((evt.loaded / evt.total) * 100))
      })
      // Setelah impor, tampilan otomatis pindah ke sumber data yang baru diisi
      // (Data Cleansing -> shp_persil_cleansing, Data Sebelum Cleansing -> shp_features).
      const sumberBaru = res.tujuan === 'cleansing' ? 'cleansing' : 'standar'
      setSumberData(sumberBaru)
      // Halaman pertama saja (atribut, TANPA geometry) — cukup untuk tabel;
      // rendering seluruh bidang di peta pratinjau dilakukan GeoServer (WMS,
      // difilter cql_filter dataset ini), bukan lagi dari respons ini.
      const detail = await apiShowDataset(res.dataset.kode, { page: 1, limit: BARIS_PER_HALAMAN, sumber: sumberBaru })
      setHasil({ ...detail, uploadTerbaru: res.upload })
      setBarisAtribut(detail.data ?? [])
      setGroupCode(res.dataset.kode)
      setUploadState('idle')
      setHalaman(1)
      setFilterJenisAnomali('')
      setFilterStatusAnomali('')
      setFilterNibInput('')
      fetchDatasets(sumberBaru)
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } catch (e) {
      const pesan = e?.response?.data?.message
        || e?.response?.data?.errors?.file?.[0]
        || 'Gagal mengunggah/memproses file. Pastikan backend Laravel & database berjalan.'
      setUploadError(pesan)
      setUploadState('error')
    }
  }

  /** Menampilkan kembali kategori yang sudah tersimpan ke peta (tanpa upload ulang). */
  const lihatDataset = async (d) => {
    try {
      const detail = await apiShowDataset(d.kode, { page: 1, limit: BARIS_PER_HALAMAN, sumber: sumberData })
      setHasil(detail)
      setBarisAtribut(detail.data ?? [])
      setGroupCode(d.kode)
      setFile(null)
      setUploadState('idle')
      setUploadError('')
      setSelected(null)
      setMapFocus(null)
      setMapHighlight(null)
      setHalaman(1)
      setFilterJenisAnomali('')
      setFilterStatusAnomali('')
      setFilterNibInput('')
      setTampilkanRincianAnomali(false)
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } catch {
      alert('Gagal memuat data kategori ini.')
    }
  }

  // Debounce kotak pencarian NIB (tunggu 400ms jeda ketikan) supaya tidak
  // mengirim request ke backend di setiap ketukan tombol — baru setelah
  // user berhenti mengetik sejenak, filterNib (yang dipakai efek fetch di
  // bawah) benar-benar diperbarui.
  useEffect(() => {
    const t = setTimeout(() => setFilterNib(filterNibInput.trim()), 400)
    return () => clearTimeout(t)
  }, [filterNibInput])

  // Berpindah halaman tabel, atau mengganti dropdown pencarian anomali/prioritas
  // -> minta atribut halaman tsb dari backend (server-side pagination + filter).
  // Geometry tidak pernah diminta di sini; peta tetap dirender WMS dan tidak
  // terpengaruh perpindahan halaman/filter tabel ini.
  useEffect(() => {
    if (!hasil?.dataset?.kode) return
    setLoadingBaris(true)
    apiShowDataset(hasil.dataset.kode, {
      page: halaman,
      limit: BARIS_PER_HALAMAN,
      jenisAnomali: filterJenisAnomali || undefined,
      statusAnomali: filterStatusAnomali || undefined,
      nib: filterNib || undefined,
      sumber: hasil.sumber ?? sumberData,
    })
      .then((detail) => {
        setBarisAtribut(detail.data ?? [])
        // total_fitur ikut menyesuaikan hasil filter yang aktif (dihitung backend).
        // SEBELUMNYA hanya total_fitur yang di-merge ke sini — geoserver &
        // geoserver_validasi (yang berisi sld_body, ikut berubah tiap kali
        // filter status_anomali berganti supaya bidang "Sehat" digambar
        // hijau — lihat AnomaliSldBuilder::build $tampilkanSehat) dibuang
        // begitu saja, jadi peta selalu memakai sld_body LAMA dari saat
        // dataset pertama kali dibuka (belum ada filter aktif). Sekarang
        // ikut di-merge supaya peta (WMS) selalu memakai style TERBARU
        // sesuai dropdown yang sedang aktif.
        setHasil((h) => (h ? {
          ...h,
          total_fitur: detail.total_fitur,
          geoserver: detail.geoserver ?? h.geoserver,
          geoserver_validasi: detail.geoserver_validasi ?? h.geoserver_validasi,
          geoserver_titik: detail.geoserver_titik ?? h.geoserver_titik,
          geoserver_vektor: detail.geoserver_vektor ?? h.geoserver_vektor,
          // Echo kategori (lihat ImporShpController::show()) — dipakai
          // `filtersSudahSesuaiKategori` di bawah sebagai penanda sinkronisasi
          // antara sld_body (warna, dari response INI, baru sampai setelah
          // fetch selesai) dengan filterJenisAnomali (state lokal, berubah
          // INSTAN saat dropdown diganti).
          kategori_terpilih: 'kategori_terpilih' in detail ? detail.kategori_terpilih : h.kategori_terpilih,
        } : h))
      })
      .catch(() => setBarisAtribut([]))
      .finally(() => setLoadingBaris(false))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [halaman, hasil?.dataset?.kode, filterJenisAnomali, filterStatusAnomali, filterNib])

  // Setiap kali dropdown filter atau pencarian NIB berubah, kembali ke halaman 1.
  useEffect(() => { setHalaman(1) }, [filterJenisAnomali, filterStatusAnomali, filterNib])

  // Bidang sehat tidak punya jenis anomali sama sekali — kalau status
  // diganti ke "Sehat", kosongkan dropdown jenis anomali (juga di-disable di
  // JSX) supaya tidak ada kombinasi filter yang kontradiktif & selalu kosong.
  useEffect(() => {
    if (filterStatusAnomali === 'sehat') setFilterJenisAnomali('')
  }, [filterStatusAnomali])

  /** Diklik dari baris tabel: tampilkan panel detail, gerakkan peta ke lokasi
   *  bidang tsb (flyTo), dan sorot (highlight) bentuknya lewat geometry yang
   *  diambil terpisah via WFS — sesuai arsitektur baru, geometry TIDAK lagi
   *  ikut termuat sekaligus bersama seluruh tabel. */
  const pilihBaris = async (p) => {
    setSelected(p)
    if (p.center_lat != null && p.center_lng != null) {
      setMapFocus({ lat: p.center_lat, lng: p.center_lng, zoom: 18 })
    }
    setMapHighlight(null)
    if (!hasil?.geoserver || p.id == null) return
    try {
      const feature = await fetchWfsFeature(hasil.geoserver, { id: p.id })
      if (feature) setMapHighlight(feature)
    } catch {
      // GeoServer/WFS tidak terjangkau — peta tetap flyTo ke lokasinya,
      // hanya outline highlight yang tidak tampil.
    }
  }

  // Hapus BIDANG TANAH = menghapus KESELURUHAN project (bidang, titik, vektor, riwayat upload),
  // karena titik & vektor bergantung pada bidang. Titik/vektor boleh dihapus sendiri
  // (hapusTitik / hapusVektor).
  const hapusDataset = async (d) => {
    if (sumberData === 'cleansing') {
      if (!confirm(
        `Menghapus Data Cleansing project "${d.kode}" (${formatNumber(d.total_fitur)} bidang).\n`
        + 'Data Sebelum Cleansing project ini TIDAK ikut terhapus.\n\nLanjutkan?'
      )) return
    } else if (!confirm(
      `Menghapus BIDANG TANAH akan menghapus KESELURUHAN data project "${d.kode}":\n`
      + `• bidang tanah (${formatNumber(d.total_fitur)})\n`
      + `• titik (${formatNumber(d.total_titik ?? 0)})\n`
      + `• vektor (${formatNumber(d.total_vektor ?? 0)})\n`
      + '• seluruh riwayat upload\n\n'
      + 'Tindakan ini tidak bisa dibatalkan. Lanjutkan?'
    )) return
    try {
      await apiDeleteDataset(d.kode, { sumber: sumberData })
      if (hasil?.dataset?.kode === d.kode) { setHasil(null); setBarisAtribut([]) }
      fetchDatasets()
    } catch {
      alert('Gagal menghapus kategori.')
    }
  }

  // Hapus HANYA titik project ini (bidang & vektor tetap ada). Setelah itu file titik
  // yang sama bisa diunggah ulang.
  const hapusTitik = async (d) => {
    if (!confirm(`Hapus SEMUA titik (${formatNumber(d.total_titik)}) di project "${d.kode}"?\nBidang tanah & vektor tidak ikut terhapus.`)) return
    try {
      await apiDeleteTitikDataset(d.kode, { sumber: sumberData })
      if (hasil?.dataset?.kode === d.kode) setHasil((h) => (h ? { ...h, total_titik: 0 } : h))
      fetchDatasets()
    } catch {
      alert('Gagal menghapus titik.')
    }
  }

  const hapusVektor = async (d) => {
    if (!confirm(`Hapus SEMUA vektor (${formatNumber(d.total_vektor)}) di project "${d.kode}"?\nBidang tanah & titik tidak ikut terhapus.`)) return
    try {
      await apiDeleteVektorDataset(d.kode, { sumber: sumberData })
      if (hasil?.dataset?.kode === d.kode) setHasil((h) => (h ? { ...h, total_vektor: 0 } : h))
      fetchDatasets()
    } catch {
      alert('Gagal menghapus vektor.')
    }
  }

  // zipAsli = true untuk upload lama yang zip aslinya masih tersimpan; false untuk
  // upload baru, yang shapefile-nya disusun ulang oleh GeoServer saat diunduh
  // (lihat ImporShpController::download()).
  const unduhZip = async (uploadId, namaFile, zipAsli = false) => {
    try {
      const blob = await apiDownloadUploadZip(uploadId)
      const nama = zipAsli ? namaFile : `${(namaFile || `upload-${uploadId}`).replace(/\.(zip|gpkg)$/i, '')}_export.zip`
      downloadBlob(nama, blob, 'application/zip')
    } catch (err) {
      // Respons error dari backend berupa Blob (responseType 'blob') -> baca pesan aslinya.
      let pesan = ''
      try {
        const data = err?.response?.data
        if (data instanceof Blob) pesan = JSON.parse(await data.text())?.message || ''
      } catch { /* abaikan */ }
      alert(`Gagal mengunduh shapefile.${pesan ? `\n\n${pesan}` : ''}`)
    }
  }

  // Unduh SHP satu jenis data (bidang | titik) satu project, langsung dari GeoServer
  // lewat backend (lihat ImporShpController::unduhDataset()).
  const unduhShpJenis = async (kode, jenis) => {
    try {
      const blob = await apiDownloadDatasetShp(kode, jenis, { sumber: sumberData })
      downloadBlob(`${kode}_${jenis}.zip`, blob, 'application/zip')
    } catch (err) {
      let pesan = ''
      try {
        const data = err?.response?.data
        if (data instanceof Blob) pesan = JSON.parse(await data.text())?.message || ''
      } catch { /* abaikan */ }
      alert(`Gagal mengunduh SHP ${jenis}.${pesan ? `\n\n${pesan}` : ''}`)
    }
  }

  /**
   * Tombol "Run" (wadah sementara — DUMMY, backend menyusul): klik ->
   * status 'running' (tombol nonaktif + spinner), lalu setelah simulasi
   * proses selesai -> status 'done' (tombol berubah hijau). Tidak
   * memanggil API apa pun untuk sekarang.
   */
  const jalankanRun = (d) => {
    if (runStatus[d.id] === 'running') return
    setRunStatus((prev) => ({ ...prev, [d.id]: 'running' }))
    setTimeout(() => {
      setRunStatus((prev) => ({ ...prev, [d.id]: 'done' }))
    }, 1800)
  }

  const kantahOptions = useMemo(() => {
    const peta = new Map()
    datasets.forEach((d) => { if (d.kantah) peta.set(String(d.kantah.id), d.kantah.nama) })
    return Array.from(peta, ([id, nama]) => ({ id, nama })).sort((a, b) => a.nama.localeCompare(b.nama))
  }, [datasets])

  const groupOptions = useMemo(() => datasets.map((d) => d.kode).sort(), [datasets])

  const filteredDatasets = useMemo(() => {
    return datasets.filter((d) => {
      if (riwayatFilter !== 'semua' && d.kode !== riwayatFilter) return false
      if (filterKantah !== 'semua' && String(d.kantah?.id) !== filterKantah) return false
      if (riwayatSearch) {
        const q = riwayatSearch.toLowerCase()
        const cocok = [d.kode, d.nama, d.wilayah, d.kelurahan]
          .some((teks) => (teks || '').toLowerCase().includes(q))
        if (!cocok) return false
      }
      return true
    })
  }, [datasets, riwayatFilter, riwayatSearch, filterKantah])

  // Setiap kali filter/pencarian kategori berubah, kembali ke halaman 1 —
  // supaya tidak "nyangkut" di halaman kosong kalau hasil filter jadi lebih sedikit.
  useEffect(() => { setHalamanKategori(1) }, [riwayatFilter, riwayatSearch, filterKantah])

  const totalHalamanKategori = Math.max(1, Math.ceil(filteredDatasets.length / KATEGORI_PER_HALAMAN))
  const datasetsDitampilkan = useMemo(
    () => filteredDatasets.slice((halamanKategori - 1) * KATEGORI_PER_HALAMAN, halamanKategori * KATEGORI_PER_HALAMAN),
    [filteredDatasets, halamanKategori],
  )

  // ---- Pilih banyak project lalu hapus sekaligus ("Hapus Terpilih") ----
  const [terpilih, setTerpilih] = useState([]) // array kode dataset yang dicentang
  const [sedangHapusBanyak, setSedangHapusBanyak] = useState(false)
  const terpilihSet = useMemo(() => new Set(terpilih), [terpilih])

  // Bila daftar berubah (filter/hapus), buang pilihan yang sudah tidak ada.
  useEffect(() => {
    setTerpilih((prev) => prev.filter((k) => datasets.some((d) => d.kode === k)))
  }, [datasets])

  const semuaHalamanTerpilih = datasetsDitampilkan.length > 0 && datasetsDitampilkan.every((d) => terpilihSet.has(d.kode))
  const semuaHasilFilterTerpilih = filteredDatasets.length > 0 && filteredDatasets.every((d) => terpilihSet.has(d.kode))

  const toggleTerpilih = (kode) =>
    setTerpilih((prev) => (prev.includes(kode) ? prev.filter((k) => k !== kode) : [...prev, kode]))

  const toggleSemuaHalaman = () => {
    const kodeHalaman = datasetsDitampilkan.map((d) => d.kode)
    setTerpilih((prev) => (semuaHalamanTerpilih
      ? prev.filter((k) => !kodeHalaman.includes(k))
      : Array.from(new Set([...prev, ...kodeHalaman]))))
  }

  // Pilih SEMUA hasil filter/pencarian (lintas halaman) — mis. cari "bekasi" lalu pilih semuanya.
  const pilihSemuaHasilFilter = () =>
    setTerpilih((prev) => Array.from(new Set([...prev, ...filteredDatasets.map((d) => d.kode)])))

  const hapusTerpilih = async () => {
    const daftar = datasets.filter((d) => terpilihSet.has(d.kode))
    if (daftar.length === 0) return
    const jalur = user?.type === 'validator' ? 'VALIDATOR' : (sumberData === 'cleansing' ? 'CLEANSING' : 'CHECKER')
    const totalBidang = daftar.reduce((a, d) => a + (d.total_fitur || 0), 0)
    const totalTitik = daftar.reduce((a, d) => a + (d.total_titik || 0), 0)
    const totalVektor = daftar.reduce((a, d) => a + (d.total_vektor || 0), 0)
    const contoh = daftar.slice(0, 8).map((d) => `  - ${d.kode}`).join('\n')
    const sisa = daftar.length > 8 ? `\n  ... dan ${daftar.length - 8} project lainnya` : ''
    if (!confirm(
      `Hapus data ${jalur} pada ${formatNumber(daftar.length)} project terpilih?\n\n${contoh}${sisa}\n\n`
      + `Yang akan terhapus (hanya data ${jalur} Anda):\n`
      + `• bidang tanah (${formatNumber(totalBidang)})\n`
      + `• titik (${formatNumber(totalTitik)})\n`
      + `• vektor (${formatNumber(totalVektor)})\n`
      + '• riwayat upload jalur ini\n\n'
      + 'Data jalur lain (checker/validator lain) tidak ikut terhapus. Tindakan ini tidak bisa dibatalkan. Lanjutkan?'
    )) return
    setSedangHapusBanyak(true)
    try {
      const hasilHapus = await apiDeleteDatasetBanyak(daftar.map((d) => d.kode), { sumber: sumberData })
      if (hasil?.dataset?.kode && terpilihSet.has(hasil.dataset.kode)) { setHasil(null); setBarisAtribut([]) }
      setTerpilih([])
      await fetchDatasets()
      if (hasilHapus?.gagal?.length) alert(`Sebagian gagal dihapus: ${hasilHapus.gagal.join(', ')}`)
    } catch (e) {
      alert(e?.response?.data?.message || 'Gagal menghapus project terpilih.')
    } finally {
      setSedangHapusBanyak(false)
    }
  }

  // Total & jumlah anomali untuk KARTU RINGKASAN ATAS (Total Bidang / Anomali
  // Terdeteksi / Bidang Sehat) SELALU dari SELURUH kategori ini, TIDAK
  // terpengaruh dropdown pencarian anomali/prioritas di tabel "Daftar Bidang"
  // di bawahnya — supaya angkanya tetap konsisten sebagai ringkasan kategori.
  const totalFiturDataset = hasil?.dataset?.total_fitur ?? hasil?.total_fitur ?? 0
  const totalAnomali = hasil?.dataset?.total_anomali ?? 0
  // Bidang sehat = total - anomali. Di-clamp ke 0 (tidak boleh minus) untuk
  // jaga-jaga bila kedua angka sumbernya berbeda basis (mis. delay refresh
  // setelah hapus/edit data).
  const bidangSehat = Math.max(0, totalFiturDataset - totalAnomali)

  // Rincian jumlah anomali PER JENIS (mis. Overlap-gap: 12, Non Bidang: 5, ...)
  // dihitung backend dari SELURUH kategori ini (lihat ImporShpController::show).
  const anomaliPerJenis = hasil?.anomali_per_jenis ?? []

  // Total untuk tabel "Daftar Bidang" — ikut menyesuaikan dropdown pencarian
  // anomali/prioritas yang aktif di tabel ini (lihat adaFilterAktif di bawah).
  const adaFilterAktif = Boolean(filterJenisAnomali || filterStatusAnomali || filterNib)
  const totalFitur = adaFilterAktif ? (hasil?.total_fitur ?? 0) : totalFiturDataset
  const filterKategoriSudahSesuai = (hasil?.kategori_terpilih || '') === (filterJenisAnomali || '')

  const cqlFilterPeta = useMemo(() => {
    const bagian = [hasil?.cql_filter].filter(Boolean)
    if (filterJenisAnomali && filterKategoriSudahSesuai) {
      const kolom = JENIS_ANOMALI_OPTIONS.find((j) => j.kode === filterJenisAnomali)?.kolom
      if (kolom) bagian.push(`${kolom} = true`)
    }
    if (filterStatusAnomali === 'sehat') {
      bagian.push(`status_anomali <> 'anomali'`)
    } else if (filterStatusAnomali === 'anomali') {
      bagian.push(`status_anomali = 'anomali'`)
    }
    return bagian.length ? bagian.map((b) => `(${b})`).join(' AND ') : null
  }, [hasil?.cql_filter, filterJenisAnomali, filterKategoriSudahSesuai, filterStatusAnomali])

  const wmsConfigDataset = useMemo(
    () => (hasil?.geoserver && tampilkanLayerChecker ? buildWmsLayerProps(hasil.geoserver, { cqlFilter: cqlFilterPeta }) : null),
    [hasil?.geoserver, cqlFilterPeta, tampilkanLayerChecker]
  )

  // Layer titik pendukung (overlap/gap) — cql_filter-nya datang dari backend
  // (dataset + tipe_data), TIDAK memakai filter anomali polygon di atas.
  const wmsConfigTitik = useMemo(
    () => (hasil?.geoserver_titik && (hasil?.total_titik ?? 0) > 0
      ? buildWmsLayerProps(hasil.geoserver_titik, { cqlFilter: hasil.geoserver_titik.cql_filter })
      : null),
    [hasil?.geoserver_titik, hasil?.total_titik]
  )

  // Layer vektor pendukung (garis) — sama polanya dengan titik: cql_filter dari backend
  // (dataset + tipe_data), TIDAK memakai filter anomali polygon di atas.
  const wmsConfigVektor = useMemo(
    () => (hasil?.geoserver_vektor && (hasil?.total_vektor ?? 0) > 0
      ? buildWmsLayerProps(hasil.geoserver_vektor, { cqlFilter: hasil.geoserver_vektor.cql_filter })
      : null),
    [hasil?.geoserver_vektor, hasil?.total_vektor]
  )

  const wmsConfigValidasi = useMemo(
    () => (
        hasil?.geoserver_validasi && tampilkanLayerValidator
            ? buildWmsLayerProps(
                hasil.geoserver_validasi,
                {
                    cqlFilter: cqlFilterPeta
                }
            )
            : null
    ),
    [hasil?.geoserver_validasi, cqlFilterPeta, tampilkanLayerValidator]
)

  // Pagination SERVER-SIDE: `barisAtribut` hanya berisi baris halaman aktif
  // (lihat useEffect di atas yang memuat ulang saat `halaman` berubah) — jadi
  // di sini tidak ada lagi pemotongan array di frontend seperti versi lama.
  const totalHalaman = Math.max(1, Math.ceil(totalFitur / BARIS_PER_HALAMAN))
  const baris = barisAtribut

  return (
    <main className="flex-1 p-4 sm:p-6 space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Impor Data Bidang (SHP)</h1>
        <p className="text-xs text-slate-500 mt-1">Unggah data shapefile bidang tanah (Polygon) untuk diproses, dideteksi anomalinya, dan disimpan menurut kategori (mis. cimahi_a, cimahi_b). Data pendukung berupa titik (Point) dan vektor garis (Line) juga diunggah di sini, dengan kode kategori yang sama.</p>
      </div>

      {/* Contoh Data yang Benar — supaya format field .dbf ketebak SEBELUM upload,
          bukan baru ketahuan salah setelah backend menolak. Field WAJIB di sini
          harus sama persis dengan ShpImportService::FIELD_WAJIB di backend. */}
      <div className="card p-5 space-y-3 border border-blue-100 bg-blue-50/40">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div className="flex items-start gap-2">
            <Info size={16} className="text-blue-600 shrink-0 mt-0.5" />
            <div>
              <h2 className="font-semibold text-slate-800 text-sm">Contoh Data yang Benar (Format Field SHP)</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Zip harus berisi <code className="bg-white px-1 rounded border border-slate-200">.shp</code>, <code className="bg-white px-1 rounded border border-slate-200">.dbf</code>, <code className="bg-white px-1 rounded border border-slate-200">.shx</code> (dan sebaiknya <code className="bg-white px-1 rounded border border-slate-200">.prj</code>). Nama kolom atribut di .dbf tidak peka huruf besar/kecil, tapi ejaannya harus persis seperti contoh di bawah.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <a
              href="/contoh/contoh_shp_bidang_tanah.zip"
              download
              className="flex items-center gap-1.5 text-xs font-medium text-blue-700 bg-white border border-blue-200 px-3 py-1.5 rounded-lg hover:bg-blue-50"
            >
              <Download size={13} /> Unduh Contoh SHP (.zip)
            </a>
            <button
              onClick={() => setTampilkanContohField((v) => !v)}
              className="flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-800"
            >
              <Table2 size={13} />
              {tampilkanContohField ? 'Sembunyikan rincian field' : 'Lihat rincian field'}
              {tampilkanContohField ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
            </button>
          </div>
        </div>

        {tampilkanContohField && (
          <div className="overflow-x-auto -mx-1">
            <div className="flex items-start gap-2 text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-2.5 mb-2">
              <AlertTriangle size={13} className="shrink-0 mt-0.5" />
              <span>
                Kolom teks di database dibatasi maks. 254 karakter (batas kolom teks format DBF). Jika ada nilai yang lebih panjang dari itu, upload akan gagal dengan error &quot;value too long for type character varying&quot; — persingkat isinya lalu unggah ulang.
              </span>
            </div>
            <table className="w-full text-xs border-collapse min-w-[860px]">
              <thead>
                <tr className="text-left text-slate-500 border-b border-blue-100">
                  <th className="py-1.5 px-2 font-medium">Kolom (.dbf)</th>
                  <th className="py-1.5 px-2 font-medium">Wajib?</th>
                  <th className="py-1.5 px-2 font-medium">Maks. Karakter</th>
                  <th className="py-1.5 px-2 font-medium">Contoh Nilai</th>
                  <th className="py-1.5 px-2 font-medium">Keterangan</th>
                </tr>
              </thead>
              <tbody className="text-slate-700">
                {[
                  ['ID', true, 80, '1ECFA65FE5480...', 'ID unik bawaan file SHP — WAJIB terisi & tidak boleh sama di baris lain (dipakai langsung sebagai ID data di database)'],
                  ['KODEWILAYA', true, 10, '32050101', 'Kode wilayah administrasi'],
                  ['KECAMATAN', true, 30, 'GARUT KOTA', 'Nama kecamatan (huruf besar, konsisten dengan data BPN)'],
                  ['KELURAHAN', true, 30, 'SUKAGALIH', 'Nama kelurahan/desa (huruf besar)'],
                  ['NIB', true, 20, '00101', 'Nomor Identifikasi Bidang — boleh diisi "-" bila belum ada'],
                  ['OVERLAP', false, 5, 'YA', 'Opsional (anomali) — YA / TIDAK'],
                  ['GAP', false, 5, 'TIDAK', 'Opsional (anomali) — YA / TIDAK / kosong (NULL)'],
                  ['OTHER', false, 50, 'sliver', 'Opsional (anomali) — polygon-inside-hole, polygon with hole, atau sliver; kosong / TIDAK = tidak ada'],
                  ['NON_BIDANG', false, 10, 'false', 'Opsional (anomali) — boolean teks: true/false (bisa juga T/F, Y/N, 1/0) — anomali Non Bidang'],
                  ['BATAS_ADM', false, 10, 'false', 'Opsional (anomali) — boolean, anomali di luar batas administrasi'],
                  ['BIDTDKTEPA', false, 10, 'false', 'Opsional (anomali) — boolean, anomali bidang tidak tepat'],
                  ['LUAS_SU', false, 10, 'false', 'Opsional (anomali) — boolean, anomali luas tidak sesuai Surat Ukur'],
                  ['LUASSERAGA', false, 10, 'false', 'Opsional (anomali) — boolean, anomali bentuk bidang tidak seragam'],
                  ['LU_TDK_WAJ', false, 10, 'false', 'Opsional (anomali) — boolean, anomali luas bidang tidak wajar'],
                  ['ACC_FOTO', false, 254, '', 'Opsional — data akses foto'],
                  ['LUASTERTUL', false, null, '900.00', 'Luas tertulis (opsional, numerik)'],
                  ['LUASPETA', false, null, '895.50', 'Luas hasil pengukuran peta (opsional, numerik)'],
                  ['TIPEHAK', false, 20, 'Hak Milik', 'Opsional — isi "Kosong" bila tidak ada'],
                  ['TIPEPRODUK', false, 20, 'PTSL', 'Opsional'],
                  ['TAHUN', false, null, '2026', 'Opsional, numerik'],
                  ['SUMBERGEOM', false, 20, 'GPS', 'Opsional'],
                  ['ALATUKUR', false, 20, 'GPS RTK', 'Opsional'],
                  ['PENGGUNAAN', false, 20, 'Tanah Darat', 'Opsional — isi "Kosong" bila tidak ada'],
                  ['METODUKUR', false, 20, 'Terestris', 'Opsional'],
                  ['KETERANGAN', false, 254, '', 'Opsional — teks bebas, mis. "Jalan", "Sungai", "overlap:otomatis; gap:otomatis" (kosongkan bila tidak perlu)'],
                ].map(([kolom, wajib, maks, contoh, ket]) => (
                  <tr key={kolom} className="border-b border-blue-50 last:border-0">
                    <td className="py-1.5 px-2 font-mono">{kolom}</td>
                    <td className="py-1.5 px-2">
                      {wajib
                        ? <span className="text-red-600 font-medium">Wajib</span>
                        : <span className="text-slate-400">Opsional</span>}
                    </td>
                    <td className="py-1.5 px-2 text-slate-500">{maks ? `${maks} char` : '—'}</td>
                    <td className="py-1.5 px-2 font-mono text-slate-600">{contoh || <span className="text-slate-300">(kosong)</span>}</td>
                    <td className="py-1.5 px-2 text-slate-500">{ket}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="text-[11px] text-slate-400 mt-2">
              File contoh yang diunduh (<code className="bg-white px-1 rounded border border-slate-200">contoh_shp_bidang_tanah.zip</code>) berisi 8 bidang: 1 sehat dan 7 lainnya masing-masing mewakili satu jenis anomali (Overlap-gap, Non Bidang, Luar Batas ADM, Bidang Tidak Tepat, Luas Tidak Sesuai SU, Bentuk Tidak Seragam, Luas Tidak Wajar) — siap diunggah langsung untuk dicoba.
            </p>
          </div>
        )}
      </div>

      {!hasil && (
        <div className="card p-5 space-y-4">
          <div
            onDragOver={(e) => { e.preventDefault(); setDragOver(true) }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault()
              setDragOver(false)
              pickFile(e.dataTransfer.files?.[0])
            }}
            onClick={() => fileInputRef.current?.click()}
            className={`rounded-xl border-2 border-dashed p-8 text-center cursor-pointer transition-colors ${
              dragOver ? 'border-blue-500 bg-blue-50' : 'border-slate-300 hover:bg-slate-50'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept={formatAktif.accept}
              className="hidden"
              onChange={(e) => pickFile(e.target.files?.[0])}
            />
            {!file ? (
              <>
                <UploadCloud size={32} className="mx-auto text-slate-400 mb-3" />
                <p className="text-sm font-medium text-slate-700">Seret file ke sini, atau klik untuk memilih</p>
                <p className="text-xs text-slate-400 mt-1">{formatAktif.petunjuk}</p>
              </>
            ) : (
              <div className="flex items-center justify-center gap-3">
                <FileArchive size={28} className="text-blue-600 shrink-0" />
                <div className="text-left">
                  <p className="text-sm font-medium text-slate-700">{file.name}</p>
                  <p className="text-xs text-slate-400">{(file.size / 1024).toFixed(0)} KB</p>
                </div>
                <button onClick={(e) => { e.stopPropagation(); reset() }} className="text-slate-400 hover:text-red-500 ml-2">
                  <X size={16} />
                </button>
              </div>
            )}
          </div>

          {/* Pilihan tujuan kirim (standar -> shp_features, cleansing -> shp_persil_cleansing) & format file */}
          <div className="grid gap-4 md:grid-cols-2">
            <fieldset>
              <legend className="text-xs font-medium text-slate-600 mb-1.5 flex items-center gap-1">
                <Send size={12} /> Kirim data sebagai
              </legend>
              <div className="space-y-2">
                {tujuanTersedia.map((t) => {
                  const Ikon = t.ikon
                  const aktif = tujuanKirim === t.kode
                  return (
                    <label
                      key={t.kode}
                      className={`flex items-start gap-3 rounded-lg border p-3 cursor-pointer transition-colors ${
                        aktif ? 'border-blue-500 bg-blue-50/60' : 'border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <input
                        type="radio"
                        name="tujuan-kirim"
                        value={t.kode}
                        checked={aktif}
                        onChange={() => setTujuanKirim(t.kode)}
                        className="mt-1 accent-blue-600"
                      />
                      <Ikon size={16} className={`mt-0.5 shrink-0 ${aktif ? 'text-blue-600' : 'text-slate-400'}`} />
                      <span>
                        <span className="block text-sm font-medium text-slate-800">{t.label}</span>
                        <span className="block text-[11px] text-slate-500">{t.ket}</span>
                      </span>
                    </label>
                  )
                })}
              </div>
            </fieldset>

            <div>
              <label htmlFor="format-data" className="text-xs font-medium text-slate-600 mb-1.5 flex items-center gap-1">
                <Layers size={12} /> Format file
              </label>
              <select
                id="format-data"
                value={formatData}
                onChange={(e) => { setFormatData(e.target.value); setFile(null); if (fileInputRef.current) fileInputRef.current.value = '' }}
                className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2"
              >
                {FORMAT_DATA.map((f) => <option key={f.kode} value={f.kode}>{f.label}</option>)}
              </select>
              <p className="text-[11px] text-slate-400 mt-1.5">
                Mengganti format akan mengosongkan file yang sudah dipilih.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-end gap-3">
            <div className="flex-1 min-w-[200px]">
              <label className="text-xs font-medium text-slate-600 mb-1 flex items-center gap-1">
                <Tag size={12} /> Kode Kategori
              </label>
              <input
                type="text"
                list="daftar-kategori"
                value={groupCode}
                onChange={(e) => { setGroupCode(e.target.value); setGroupCodeTouched(true) }}
                placeholder="mis. cimahi_a"
                className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2"
              />
              <datalist id="daftar-kategori">
                {groupOptions.map((g) => <option key={g} value={g} />)}
              </datalist>
            </div>
            <button
              onClick={mulaiUnggah}
              disabled={!file || uploadState === 'uploading'}
              className="flex items-center gap-2 bg-blue-600 text-white text-sm font-medium px-5 py-2.5 rounded-lg hover:bg-blue-700 disabled:opacity-50"
            >
              {uploadState === 'uploading' ? <Loader2 size={16} className="animate-spin" /> : <UploadCloud size={16} />}
              {uploadState === 'uploading' ? `Memproses... ${uploadProgress < 100 ? `${uploadProgress}%` : ''}` : 'Unggah & Proses'}
            </button>
          </div>
          {adalahAdmin && (
            <div className="flex-1 min-w-[200px] max-w-sm">
              <label className="text-xs font-medium text-slate-600 mb-1 block">Kantah Pemilik (khusus admin)</label>
              <select
                value={kantahId}
                onChange={(e) => setKantahId(e.target.value)}
                className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2"
              >
                <option value="">— pilih kantah (wajib untuk kategori baru) —</option>
                {kantahList.map((k) => (
                  <option key={k.id} value={k.id}>{k.nama || k.kode}</option>
                ))}
              </select>
            </div>
          )}
          <div className="text-[11px] text-slate-500 bg-slate-50 rounded-lg p-3 space-y-1">
            <p className="font-medium text-slate-600">Jenis data dikenali otomatis dari tipe geometri file:</p>
            <ul className="list-disc pl-4 space-y-0.5">
              <li><b>Polygon</b> — bidang tanah (unggah lebih dulu ke kategori).</li>
              <li><b>Point</b> — titik overlap/gap. Kolom wajib: <code className="bg-white px-1 rounded border border-slate-200">ANOMALI_ID</code>, <code className="bg-white px-1 rounded border border-slate-200">JENIS</code>.</li>
              <li><b>Line</b> — vektor garis. Kolom wajib: <code className="bg-white px-1 rounded border border-slate-200">VP_ID</code> (tidak boleh sama); <code className="bg-white px-1 rounded border border-slate-200">ID_BLOK</code> dan <code className="bg-white px-1 rounded border border-slate-200">ID</code> opsional.</li>
            </ul>
            <p>Satu file berisi satu layer (zip shapefile, atau satu layer GeoPackage). Titik dan garis hanya bisa diunggah ke kategori yang sudah punya data bidang.</p>
          </div>
          <p className="text-[11px] text-slate-400 -mt-2">
            Gunakan kode yang sama untuk beberapa file agar semuanya terkumpul dalam satu kategori, mis. <code className="bg-slate-100 px-1 rounded">cimahi_a</code>, <code className="bg-slate-100 px-1 rounded">cimahi_b</code>. Ketik kode yang sudah ada untuk menambahkan data baru ke kategori tersebut.
          </p>

          {uploadState === 'error' && (
            <div className="flex items-start gap-2 text-xs text-red-700 bg-red-50 border border-red-100 rounded-lg p-3">
              <AlertCircle size={14} className="shrink-0 mt-0.5" />
              {uploadError}
            </div>
          )}

          <div className="flex items-start gap-2 text-[11px] text-slate-400 bg-slate-50 rounded-lg p-3">
            <Info size={14} className="shrink-0 mt-0.5" />
            File diproses langsung oleh backend (parsing SHP/GeoPackage &amp; deteksi anomali berbasis selisih luas tertulis vs. luas peta), lalu disimpan ke database sesuai kategori di atas. File asli (zip/GeoPackage) tidak disimpan di server; tombol Unduh menyusun ulang shapefile dari database lewat GeoServer.
          </div>
        </div>
      )}

      {hasil && (
        <div className="space-y-4">
          <div className="card p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-emerald-100 text-emerald-600 flex items-center justify-center shrink-0">
                <CheckCircle2 size={20} />
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-800">
                  {hasil.uploadTerbaru ? `Impor selesai — ${hasil.uploadTerbaru.nama_file_asli}` : `Kategori ${hasil.dataset.kode}`}
                </p>
                <p className="text-xs text-slate-500">
                  {hasil.uploadTerbaru ? formatDate(hasil.uploadTerbaru.diunggah_pada) : formatDate(hasil.dataset.diperbarui_pada)}
                  {' '}&middot; Kategori: <span className="font-mono text-slate-600">{hasil.dataset.kode}</span>
                </p>
              </div>
            </div>
            <button onClick={reset} className="text-xs font-medium text-blue-600 hover:underline">Impor file lain</button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div className="card p-3 text-center">
              <Database size={16} className="mx-auto text-blue-600 mb-1" />
              <p className="text-[11px] text-slate-400">Total Bidang (Kategori Ini)</p>
              <p className="text-lg font-bold text-slate-800">{formatNumber(totalFiturDataset)}</p>
            </div>
            <div className="card p-3 text-center relative">
              {totalAnomali > 0 && (
                <button
                  onClick={() => setTampilkanRincianAnomali((v) => !v)}
                  title={tampilkanRincianAnomali ? 'Sembunyikan rincian per jenis' : 'Lihat rincian per jenis'}
                  className="absolute top-2 right-2 text-slate-300 hover:text-red-600"
                >
                  {tampilkanRincianAnomali ? <EyeOff size={14} /> : <Eye size={14} />}
                </button>
              )}
              <AlertTriangle size={16} className="mx-auto text-red-600 mb-1" />
              <p className="text-[11px] text-slate-400">Anomali Terdeteksi</p>
              <p className="text-lg font-bold text-red-600">{formatNumber(totalAnomali)}</p>
            </div>
            <div className="card p-3 text-center">
              <ShieldCheck size={16} className="mx-auto text-emerald-600 mb-1" />
              <p className="text-[11px] text-slate-400">Bidang Non-Anomali</p>
              <p className="text-lg font-bold text-emerald-600">{formatNumber(bidangSehat)}</p>
            </div>
          </div>

          {totalAnomali > 0 && tampilkanRincianAnomali && (
            <div className="card p-4">
              <div className="flex items-center justify-between mb-3">
                <h2 className="font-semibold text-slate-800 text-sm">Rincian Anomali per Jenis</h2>
                <button
                  onClick={() => setTampilkanRincianAnomali(false)}
                  title="Sembunyikan rincian per jenis"
                  className="text-slate-400 hover:text-red-600"
                >
                  <EyeOff size={14} />
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {anomaliPerJenis.map((a) => {
                  const kelasTile = `rounded-lg border p-2.5 text-center ${a.jumlah > 0 ? 'border-red-100 bg-red-50/40' : 'border-slate-100'}`
                  const isi = (
                    <>
                      <p className="text-[11px] text-slate-500 leading-snug" title={a.label}>{a.label}</p>
                      <p className={`text-base font-bold ${a.jumlah > 0 ? 'text-red-600' : 'text-slate-300'}`}>{formatNumber(a.jumlah)}</p>
                    </>
                  )

                  // Overlap-gap & Bidang tidak tepat: tile bisa diklik (chevron) untuk
                  // membuka rinciannya — overlap/gap menurut perbaikan manual/otomatis,
                  // bidang tidak tepat menurut keterangan sistematik/non-sistematik.
                  if (a.kode === 'overlap_gap' || a.kode === 'bidang_tdk_tepat') {
                    const terbuka = Boolean(bukaRincian[a.kode])
                    const judul = a.kode === 'overlap_gap'
                      ? 'rincian overlap & gap (manual / otomatis)'
                      : 'rincian sistematik / non-sistematik'
                    return (
                      <button
                        key={a.kode}
                        type="button"
                        onClick={() => setBukaRincian((prev) => ({ ...prev, [a.kode]: !prev[a.kode] }))}
                        aria-expanded={terbuka}
                        title={terbuka ? `Sembunyikan ${judul}` : `Lihat ${judul}`}
                        className={`relative w-full hover:border-red-300 transition ${kelasTile}`}
                      >
                        <span className="absolute top-1.5 right-1.5 text-slate-400">
                          {terbuka ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                        </span>
                        {isi}
                      </button>
                    )
                  }

                  return <div key={a.kode} className={kelasTile}>{isi}</div>
                })}
              </div>
              {bukaRincian.overlap_gap && (
                <div className="mt-3 rounded-lg border border-red-100 bg-red-50/30 p-3">
                  <p className="text-[11px] font-medium text-slate-600 mb-2">Titik Overlap-gap menurut cara perbaikan</p>
                  <RincianTitikPerbaikan rincian={hasil.rincian_titik} />
                </div>
              )}
              {bukaRincian.bidang_tdk_tepat && (
                <div className="mt-3 rounded-lg border border-red-100 bg-red-50/30 p-3">
                  <p className="text-[11px] font-medium text-slate-600 mb-2">Bidang tidak tepat menurut keterangan</p>
                  <RincianSifatBidangTdkTepat rincian={hasil.rincian_bidang_tdk_tepat} />
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="lg:col-span-2 card p-4">
              <div className="flex items-center justify-between gap-2 mb-3">
                <h2 className="font-semibold text-slate-800 text-sm">Peta Kategori {hasil.dataset.kode}</h2>
                {/* Pindah ke halaman Peta (WebGIS) yang sesungguhnya — otomatis
                    di-zoom & difilter ke project ini saja (lewat dataset_id di
                    URL), tapi tombol "Tampilkan semua project" di sana bisa
                    melepas filternya kalau mau lihat data kantah lain juga. */}
                <Link
                  to={`/admin/peta?dataset_id=${hasil.dataset.id}&dataset_nama=${encodeURIComponent(hasil.dataset.nama)}`}
                  className="flex items-center gap-1.5 text-xs font-medium text-blue-600 hover:text-blue-800 hover:underline shrink-0"
                >
                  <MapIcon size={13} /> Buka di Peta WebGIS
                </Link>
              </div>
              <MapView
                wmsConfig={wmsConfigDataset}
                wmsConfigValidasi={wmsConfigValidasi}
                geoserverConfigForIdentify={tampilkanLayerChecker ? hasil.geoserver : null}
                geoserverConfigForIdentifyValidasi={tampilkanLayerValidator ? hasil.geoserver_validasi : null}
                wmsConfigTitik={wmsConfigTitik}
                geoserverConfigForIdentifyTitik={hasil.geoserver_titik}
                wmsConfigVektor={wmsConfigVektor}
                geoserverConfigForIdentifyVektor={hasil.geoserver_vektor}
                bbox={hasil.bbox}
                highlight={mapHighlight}
                focus={mapFocus}
                height="380px"
                onIdentify={setMapHighlight}
                onFeatureClick={pilihBaris}
              />
            </div>

            <div className="card p-4">
              <h2 className="font-semibold text-slate-800 text-sm mb-3">Unduh Data</h2>
              <div className="space-y-2">
                {[
                  ['bidang', 'Bidang', totalFiturDataset],
                  ['titik', 'Titik', hasil.total_titik],
                ].map(([jenis, label, jumlah]) => (
                  <button
                    key={jenis}
                    onClick={() => unduhShpJenis(hasil.dataset.kode, jenis)}
                    disabled={!jumlah}
                    title={jumlah ? `Unduh SHP ${label.toLowerCase()} (langsung dari GeoServer)` : `Belum ada data ${label.toLowerCase()}`}
                    className="w-full flex items-center gap-2 text-sm border border-slate-300 rounded-lg px-3 py-2.5 text-slate-700 hover:bg-slate-50 disabled:text-slate-300 disabled:cursor-not-allowed disabled:hover:bg-transparent"
                  >
                    <FileArchive size={16} className="text-purple-600" /> Unduh SHP {label}
                    <span className="ml-auto text-[11px] text-slate-400">{formatNumber(jumlah || 0)}</span>
                  </button>
                ))}
              </div>

              <p className="text-[11px] font-medium text-slate-500 mt-4 mb-2">Riwayat file SHP asli</p>
              <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                {(hasil.riwayat_upload || []).map((u) => (
                  <button
                    key={u.id}
                    onClick={() => unduhZip(u.id, u.nama_file_asli, !!u.path_zip)}
                    disabled={u.jenis_geometri === 'line'}
                    title={u.jenis_geometri === 'line' ? 'Unduhan vektor tidak tersedia' : u.path_zip ? 'Unduh file zip asli' : 'Unduh shapefile (disusun ulang dari database via GeoServer)'}
                    className="w-full flex items-center gap-2 text-xs border border-slate-200 rounded-lg px-2.5 py-2 text-slate-600 hover:bg-slate-50 text-left disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <FileArchive size={13} className="text-purple-600 shrink-0" />
                    <span className="flex-1 min-w-0">
                      <span className="block truncate">{u.nama_file_asli}</span>
                      {/* Siapa & kapan file ini diunggah — dari kolom diunggah_oleh/diunggah_pada
                          di shp_uploads (lihat ShpImportService::proses()). Kalau diunggah_oleh
                          kosong (mis. data lama sebelum kolom ini terisi, atau diunggah lewat
                          jalur tanpa user login), cukup tampilkan tanggalnya saja. */}
                      <span className="block text-[10px] text-slate-400 truncate">
                        {formatDate(u.diunggah_pada)}
                        {u.diunggah_oleh ? ` · ${u.diunggah_oleh}` : ''}
                      </span>
                    </span>
                    <Download size={12} className="shrink-0" />
                  </button>
                ))}
                {(!hasil.riwayat_upload || hasil.riwayat_upload.length === 0) && (
                  <p className="text-xs text-slate-400">Belum ada riwayat.</p>
                )}
              </div>

              {selected && (
                <div className="mt-4 pt-4 border-t border-slate-100 text-xs space-y-1.5">
                  <p className="font-semibold text-slate-700 mb-1">Detail Bidang Terpilih</p>
                  <div className="flex justify-between"><span className="text-slate-400">NIB</span><span className="text-slate-700">{selected.nib || '-'}</span></div>
                  <div className="flex justify-between items-center"><span className="text-slate-400">Status</span><StatusAnomaliBadge status={selected.status_anomali} tingkat={selected.tingkat_keparahan} /></div>
                  <div className="flex justify-between items-start gap-2"><span className="text-slate-400 shrink-0">Jenis Anomali</span><JenisAnomaliBadge labels={selected.jenis_anomali_label} /></div>
                  <div className="flex justify-between"><span className="text-slate-400">Luas Peta</span><span className="text-slate-700">{formatArea(selected.luas_peta)}</span></div>
                  <div className="flex justify-between"><span className="text-slate-400">Selisih</span><span className="text-slate-700">{formatPercent(selected.selisih_persen)}</span></div>
                </div>
              )}
            </div>
          </div>

          <div className="card p-4 overflow-x-auto">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <h2 className="font-semibold text-slate-800 text-sm">
                Daftar Bidang ({formatNumber(totalFitur)} data)
              </h2>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <div className="relative">
                  <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    value={filterNibInput}
                    onChange={(e) => setFilterNibInput(e.target.value)}
                    placeholder="Cari NIB..."
                    title="Cari bidang berdasarkan NIB"
                    className="text-xs border border-slate-300 rounded-lg pl-7 pr-7 py-1.5 w-40"
                  />
                  {filterNibInput && (
                    <button
                      onClick={() => setFilterNibInput('')}
                      title="Hapus pencarian NIB"
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    >
                      <X size={12} />
                    </button>
                  )}
                </div>
                <select
                  value={filterJenisAnomali}
                  onChange={(e) => setFilterJenisAnomali(e.target.value)}
                  disabled={filterStatusAnomali === 'sehat'}
                  title={filterStatusAnomali === 'sehat' ? 'Bidang sehat tidak punya jenis anomali' : 'Cari berdasarkan jenis anomali'}
                  className="text-xs border border-slate-300 rounded-lg px-2 py-1.5 text-slate-600 disabled:bg-slate-50 disabled:text-slate-300 disabled:cursor-not-allowed"
                >
                  <option value="">Semua Jenis Anomali</option>
                  <optgroup label="Anomali bidang">
                    {JENIS_ANOMALI_OPTIONS.filter((j) => !KODE_DUPLIKAT.includes(j.kode)).map((j) => (
                      <option key={j.kode} value={j.kode}>{j.label}</option>
                    ))}
                  </optgroup>
                  <optgroup label="Duplikat">
                    {JENIS_ANOMALI_OPTIONS.filter((j) => KODE_DUPLIKAT.includes(j.kode)).map((j) => (
                      <option key={j.kode} value={j.kode}>{j.label}</option>
                    ))}
                  </optgroup>
                </select>
                <select
                  value={filterStatusAnomali}
                  onChange={(e) => setFilterStatusAnomali(e.target.value)}
                  title="Cari berdasarkan status anomali"
                  className="text-xs border border-slate-300 rounded-lg px-2 py-1.5 text-slate-600"
                >
                  <option value="">Semua Status</option>
                  <option value="sehat">Non-Anomali</option>
                  <option value="anomali">Anomali</option>
                </select>
                {totalHalaman > 1 && (
                  <>
                    <button
                      onClick={() => setHalaman((h) => Math.max(1, h - 1))}
                      disabled={halaman <= 1}
                      className="px-2 py-1 rounded border border-slate-300 disabled:opacity-40"
                    >
                      &laquo; Sebelumnya
                    </button>
                    <span className="text-slate-500">Halaman {halaman} / {totalHalaman}</span>
                    <button
                      onClick={() => setHalaman((h) => Math.min(totalHalaman, h + 1))}
                      disabled={halaman >= totalHalaman}
                      className="px-2 py-1 rounded border border-slate-300 disabled:opacity-40"
                    >
                      Berikutnya &raquo;
                    </button>
                  </>
                )}
              </div>
            </div>
            {/* Tombol cepat: lihat bidang yang duplikat ID Persil saja / NIB saja / geometri saja.
                Klik tombol yang sedang aktif untuk membatalkan filter. */}
            <div className="flex flex-wrap items-center gap-2 mb-3 text-xs">
              <span className="text-slate-500 font-medium">Duplikat:</span>
              {TOMBOL_DUPLIKAT.map((t) => {
                const jumlah = anomaliPerJenis.find((a) => a.kode === t.kode)?.jumlah ?? 0
                const aktif = filterJenisAnomali === t.kode
                const nonaktif = filterStatusAnomali === 'sehat' || (jumlah === 0 && !aktif)
                return (
                  <button
                    key={t.kode}
                    type="button"
                    disabled={nonaktif}
                    aria-pressed={aktif}
                    onClick={() => setFilterJenisAnomali(aktif ? '' : t.kode)}
                    title={aktif ? `Tampilkan semua bidang lagi` : `Tampilkan hanya bidang dengan ${t.label} duplikat`}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 transition disabled:opacity-40 disabled:cursor-not-allowed ${
                      aktif ? 'text-white font-semibold' : 'bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                    style={aktif ? { backgroundColor: t.warna, borderColor: t.warna } : { borderColor: '#cbd5e1' }}
                  >
                    <span className="w-2 h-2 rounded-full" style={{ backgroundColor: aktif ? '#fff' : t.warna }} />
                    {t.label}
                    <span className={aktif ? 'text-white/90' : 'text-slate-400'}>({formatNumber(jumlah)})</span>
                  </button>
                )
              })}
              {KODE_DUPLIKAT.includes(filterJenisAnomali) && (
                <span className="text-[11px] text-slate-400">
                  Bidang yang kembar ditampilkan berdampingan (diurutkan per kelompok duplikat).
                </span>
              )}
            </div>
            <table className="w-full text-xs whitespace-nowrap">
              <thead>
                <tr className="text-slate-400 text-left border-b border-slate-100">
                  <th className="py-1.5 pr-2 font-medium">ID Persil</th>
                  <th className="py-1.5 pr-2 font-medium">NIB</th>
                  <th className="py-1.5 pr-2 font-medium">Kecamatan / Kelurahan</th>
                  <th className="py-1.5 pr-2 font-medium">Jenis Anomali</th>
                  <th className="py-1.5 pr-2 font-medium">Status</th>
                  <th className="py-1.5 pr-2 font-medium text-right">Luas Tertulis</th>
                  <th className="py-1.5 font-medium text-right">Luas Peta</th>
                </tr>
              </thead>
              <tbody>
                {loadingBaris && (
                  <tr><td colSpan={7} className="py-3 text-center text-slate-400"><Loader2 size={14} className="inline animate-spin mr-1" /> Memuat...</td></tr>
                )}
                {!loadingBaris && baris.map((p) => (
                  <tr
                    key={p.id}
                    className={`border-b border-slate-50 last:border-0 hover:bg-blue-50 cursor-pointer ${selected?.id === p.id ? 'bg-blue-50' : ''}`}
                    onClick={() => pilihBaris(p)}
                    title="Klik untuk melihat lokasi bidang ini di peta"
                  >
                    <td
                      className="py-2 pr-2 text-slate-600"
                      title={p.shp_id && p.id !== p.shp_id ? `ID internal: ${p.id}` : undefined}
                    >
                      {p.shp_id ?? p.id ?? '-'}
                    </td>
                    <td className="py-2 pr-2 font-medium text-slate-700">{p.nib || '-'}</td>
                    <td className="py-2 pr-2 text-slate-600">{[p.kelurahan, p.kecamatan].filter(Boolean).join(', ') || '-'}</td>
                    <td className="py-2 pr-2"><JenisAnomaliBadge labels={p.jenis_anomali_label} /></td>
                    <td className="py-2 pr-2"><StatusAnomaliBadge status={p.status_anomali} tingkat={p.tingkat_keparahan} /></td>
                    <td className="py-2 pr-2 text-right text-slate-500">{formatArea(p.luas_tertulis)}</td>
                    <td className="py-2 text-right text-slate-500">{formatArea(p.luas_peta)}</td>
                  </tr>
                ))}
                {baris.length === 0 && (
                  <tr><td colSpan={7} className="py-6 text-center text-slate-400">Tidak ada data pada halaman ini.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="card p-4 overflow-x-auto">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h2 className="font-semibold text-slate-800 text-sm flex items-center gap-2">
            <History size={15} /> Kategori Data Tersimpan ({formatNumber(datasets.length)} Project)
          </h2>
          {tujuanTersedia.length > 1 && (
            <div className="inline-flex rounded-lg border border-slate-300 overflow-hidden text-xs" role="tablist" aria-label="Sumber data">
              {[
                ['standar', 'Data Sebelum Cleansing'],
                ['cleansing', 'Data Cleansing'],
              ].map(([kode, label]) => (
                <button
                  key={kode}
                  role="tab"
                  aria-selected={sumberData === kode}
                  onClick={() => gantiSumberData(kode)}
                  title={`Tampilkan ${label}`}
                  className={`px-3 py-1.5 font-medium transition-colors ${
                    sumberData === kode ? 'bg-blue-600 text-white' : 'bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          <div className="flex items-center gap-2">
            <div className="relative">
              <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                value={riwayatSearch}
                onChange={(e) => setRiwayatSearch(e.target.value)}
                placeholder="Cari kode / nama kategori..."
                className="text-xs border border-slate-300 rounded-lg pl-7 pr-2 py-1.5 w-52"
              />
            </div>
            {adalahAdmin && kantahOptions.length > 0 && (
              <select
                value={filterKantah}
                onChange={(e) => setFilterKantah(e.target.value)}
                className="text-xs border border-slate-300 rounded-lg px-2 py-1.5"
              >
                <option value="semua">Semua Kantah</option>
                {kantahOptions.map((k) => <option key={k.id} value={k.id}>{k.nama}</option>)}
              </select>
            )}
            <select
              value={riwayatFilter}
              onChange={(e) => setRiwayatFilter(e.target.value)}
              className="text-xs border border-slate-300 rounded-lg px-2 py-1.5"
            >
              <option value="semua">Semua Kategori</option>
              {groupOptions.map((g) => <option key={g} value={g}>{g}</option>)}
            </select>
          </div>
        </div>
        {(terpilih.length > 0 || filteredDatasets.length > 0) && (
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3 px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={semuaHasilFilterTerpilih ? () => setTerpilih([]) : pilihSemuaHasilFilter}
                disabled={filteredDatasets.length === 0}
                className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white text-slate-700 font-medium hover:bg-slate-100 disabled:opacity-40"
              >
                {semuaHasilFilterTerpilih ? 'Batal Pilih Semua' : `Pilih Semua (${formatNumber(filteredDatasets.length)})`}
              </button>
              {terpilih.length > 0 && <span className="font-semibold text-red-700">{formatNumber(terpilih.length)} project dipilih</span>}
            </div>
            {terpilih.length > 0 && (
              <button
                onClick={hapusTerpilih}
                disabled={sedangHapusBanyak}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600 text-white font-medium hover:bg-red-700 disabled:opacity-60 disabled:cursor-wait"
              >
                {sedangHapusBanyak ? <Loader2 size={13} className="animate-spin" /> : <Trash2 size={13} />}
                {sedangHapusBanyak ? 'Menghapus...' : `Hapus Semua Terpilih (${formatNumber(terpilih.length)})`}
              </button>
            )}
          </div>
        )}
        <table className="w-full text-xs whitespace-nowrap">
          <thead>
            <tr className="text-slate-400 text-left border-b border-slate-100">
              <th className="py-1.5 pr-2 w-6">
                <input
                  type="checkbox"
                  checked={semuaHalamanTerpilih}
                  onChange={toggleSemuaHalaman}
                  disabled={datasetsDitampilkan.length === 0}
                  title="Pilih semua project di halaman ini"
                  className="cursor-pointer"
                />
              </th>
              <th className="py-1.5 pr-2 font-medium">Kode Kategori</th>
              <th className="py-1.5 pr-2 font-medium">Nama / Wilayah</th>
              <th className="py-1.5 pr-2 font-medium">Diperbarui</th>
              <th className="py-1.5 pr-2 font-medium text-right">Total Bidang</th>
              <th className="py-1.5 pr-2 font-medium text-right">Anomali</th>
              <th className="py-1.5 font-medium">Aksi</th>
            </tr>
          </thead>
          <tbody>
            {loadingDatasets && (
              <tr><td colSpan={7} className="py-6 text-center text-slate-400">Memuat data...</td></tr>
            )}
            {!loadingDatasets && filteredDatasets.length === 0 && (
              errorDaftar ? (
                <tr><td colSpan={7} className="py-6 text-center text-red-500">
                  {errorDaftar}{' '}
                  <button type="button" className="underline" onClick={() => fetchDatasets()}>Coba lagi</button>
                </td></tr>
              ) : (
                <tr><td colSpan={7} className="py-6 text-center text-slate-400">Belum ada kategori data. Unggah file SHP pertama Anda di atas.</td></tr>
              )
            )}
            {datasetsDitampilkan.map((d) => (
              <tr key={d.id} className={`border-b border-slate-50 last:border-0 ${terpilihSet.has(d.kode) ? 'bg-red-50/40' : ''}`}>
                <td className="py-2 pr-2">
                  <input
                    type="checkbox"
                    checked={terpilihSet.has(d.kode)}
                    onChange={() => toggleTerpilih(d.kode)}
                    title={`Pilih ${d.kode}`}
                    className="cursor-pointer"
                  />
                </td>
                <td className="py-2 pr-2">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-mono font-medium bg-blue-50 text-blue-700">
                    <Tag size={11} /> {d.kode}
                  </span>
                </td>
                <td className="py-2 pr-2 font-medium text-slate-700">
                  {d.nama}
                  {(d.wilayah || d.kelurahan) && (
                    <span className="block text-xs font-normal text-slate-500">
                      {[d.kelurahan, d.wilayah].filter(Boolean).join(' · ')}
                    </span>
                  )}
                </td>
                <td className="py-2 pr-2 text-slate-500">
                  {formatDate(d.diperbarui_pada)}
                  {/* Nama user yang terakhir mengunggah (diunggah_oleh dari upload
                      terbaru) — sebelumnya tidak pernah ditampilkan di halaman ini. */}
                  {d.upload_terbaru?.diunggah_oleh && (
                    <span className="block text-[10px] text-slate-400">oleh {d.upload_terbaru.diunggah_oleh}</span>
                  )}
                </td>
                <td className="py-2 pr-2 text-right text-slate-500">{formatNumber(d.total_fitur)}</td>
                <td className="py-2 pr-2 text-right text-red-600 font-medium">{formatNumber(d.total_anomali)}</td>
                <td className="py-2">
                  <div className="flex items-center gap-2.5">
                    {bisaRun && sumberData === 'standar' && (
                      <button
                        onClick={() => jalankanRun(d)}
                        disabled={runStatus[d.id] === 'running'}
                        title={
                          runStatus[d.id] === 'done'
                            ? 'Sudah dijalankan'
                            : runStatus[d.id] === 'running'
                            ? 'Sedang berjalan...'
                            : 'Jalankan proses (wadah sementara, backend menyusul)'
                        }
                        className={`flex items-center gap-1 font-medium ${
                          runStatus[d.id] === 'done'
                            ? 'text-emerald-600'
                            : runStatus[d.id] === 'running'
                            ? 'text-slate-400 cursor-wait'
                            : 'text-blue-600 hover:underline'
                        }`}
                      >
                        {runStatus[d.id] === 'running' ? (
                          <Loader2 size={13} className="animate-spin" />
                        ) : runStatus[d.id] === 'done' ? (
                          <CheckCircle2 size={13} />
                        ) : (
                          <Play size={13} />
                        )}
                        {runStatus[d.id] === 'running' ? 'Memproses...' : runStatus[d.id] === 'done' ? 'Selesai' : 'Run'}
                      </button>
                    )}
                    <button onClick={() => lihatDataset(d)} title="Lihat di peta" className="text-slate-500 hover:text-blue-600">
                      <Eye size={14} />
                    </button>
                    <Link
                      to={`/admin?project=${encodeURIComponent(d.kode)}`}
                      title={`Buka di Beranda, otomatis terpilih project ${d.kode}`}
                      className="text-slate-500 hover:text-emerald-600"
                    >
                      <LayoutDashboard size={14} />
                    </Link>
                    <MenuAksiDropdown
                      label="Unduh"
                      icon={Download}
                      title="Unduh data project ini"
                      items={[
                        {
                          key: 'bidang',
                          label: 'Bidang tanah',
                          hint: d.upload_terbaru?.path_zip ? 'File SHP terbaru' : 'Disusun ulang dari database via GeoServer',
                          disabled: !d.upload_terbaru,
                          onClick: () => unduhZip(d.upload_terbaru.id, d.upload_terbaru.nama_file_asli, !!d.upload_terbaru.path_zip),
                        },
                        {
                          key: 'titik',
                          label: 'Titik',
                          hint: d.total_titik > 0 ? `${formatNumber(d.total_titik)} titik` : 'Belum ada titik',
                          disabled: !(d.total_titik > 0),
                          onClick: () => unduhShpJenis(d.kode, 'titik'),
                        },
                      ]}
                    />
                    <MenuAksiDropdown
                      label="Hapus"
                      icon={Trash2}
                      tone="red"
                      title="Hapus data project ini"
                      items={[
                        {
                          key: 'bidang',
                          label: 'Bidang tanah',
                          hint: 'Menghapus KESELURUHAN data project',
                          danger: true,
                          onClick: () => hapusDataset(d),
                        },
                        {
                          key: 'titik',
                          label: 'Titik',
                          hint: d.total_titik > 0 ? `${formatNumber(d.total_titik)} titik · bidang & vektor tetap ada` : 'Belum ada titik',
                          disabled: !(d.total_titik > 0),
                          onClick: () => hapusTitik(d),
                        },
                        {
                          key: 'vektor',
                          label: 'Vektor',
                          hint: d.total_vektor > 0 ? `${formatNumber(d.total_vektor)} vektor · bidang & titik tetap ada` : 'Belum ada vektor',
                          disabled: !(d.total_vektor > 0),
                          onClick: () => hapusVektor(d),
                        },
                      ]}
                    />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        {/* Pagination client-side (10 kategori per halaman) — daftar kategori
            sudah lengkap diambil sekali lewat apiListDataset(), jadi cukup
            dipotong per halaman di sini tanpa perlu request ulang ke server. */}
        {totalHalamanKategori > 1 && (
          <div className="flex items-center justify-between gap-2 mt-3 pt-3 border-t border-slate-100 text-xs">
            <span className="text-slate-400">
              Menampilkan {(halamanKategori - 1) * KATEGORI_PER_HALAMAN + 1}
              –{Math.min(halamanKategori * KATEGORI_PER_HALAMAN, filteredDatasets.length)} dari {formatNumber(filteredDatasets.length)} kategori
            </span>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setHalamanKategori((h) => Math.max(1, h - 1))}
                disabled={halamanKategori <= 1}
                className="px-2 py-1 rounded border border-slate-300 disabled:opacity-40"
              >
                &laquo; Sebelumnya
              </button>
              <span className="text-slate-500">Halaman {halamanKategori} / {totalHalamanKategori}</span>
              <button
                onClick={() => setHalamanKategori((h) => Math.min(totalHalamanKategori, h + 1))}
                disabled={halamanKategori >= totalHalamanKategori}
                className="px-2 py-1 rounded border border-slate-300 disabled:opacity-40"
              >
                Berikutnya &raquo;
              </button>
            </div>
          </div>
        )}
      </div>
    </main>
  )
}
import axios from 'axios'
import * as mock from '../data/mockData.js'

const API_BASE_URL = import.meta.env.VITE_API_URL || '/api'
const TOKEN_STORAGE_KEY = 'bpn_auth_token'
export { TOKEN_STORAGE_KEY }

const http = axios.create({
  baseURL: API_BASE_URL,
  timeout: 6000,
})

// Dipakai modul Penilaian (modules/penilaian/shared/api.js) agar memakai baseURL & token yang sama.
export { http }

// Menempelkan token Bearer (Laravel Sanctum) ke SETIAP request keluar,
// dibaca ulang dari localStorage tiap request (bukan disalin sekali ke
// closure) supaya selalu sinkron begitu user login/logout/ganti akun tanpa
// perlu reload halaman.
http.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_STORAGE_KEY)
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

/**
 * Autentikasi — token Bearer (Sanctum), BUKAN mock. Selalu memanggil
 * backend sungguhan karena tidak masuk akal mem-fake-kan login.
 */
export async function apiLogin(username, password) {
  const { data } = await http.post('/login', { username, password })
  return data // { token, user }
}

export async function apiLogout() {
  try {
    await http.post('/logout')
  } catch {
    // Token sudah tidak valid/kadaluwarsa di server — tetap anggap logout
    // berhasil di sisi client (token lokal akan dihapus oleh pemanggil).
  }
}

export async function apiMe() {
  const { data } = await http.get('/me')
  return data
}

// Peta endpoint -> fungsi mock yang sesuai, dipakai sebagai fallback
// otomatis jika backend Laravel belum berjalan (mis. saat demo frontend
// saja). Ini membuat dashboard tetap bisa ditampilkan end-to-end.
const MOCK_MAP = {
  '/beranda': mock.getBeranda,
  '/wilayah': mock.getWilayah,
  '/peta/bidang': mock.getPetaBidang,
  '/peta/layers': mock.getPetaLayers,
  '/anomali': mock.getAnomaliList,
  '/anomali/stats': mock.getAnomaliStats,
  '/monitoring': mock.getMonitoring,
  '/laporan/jenis': mock.getLaporanJenis,
  '/analitik/heatmap': mock.getAnalitikHeatmap,
  '/analitik/korelasi': mock.getAnalitikKorelasi,
  '/analitik/klaster': mock.getAnalitikKlaster,
  '/analitik/prediksi': mock.getAnalitikPrediksi,
  '/analitik/temporal': mock.getAnalitikTemporal,
  '/pengaturan/jenis-anomali': mock.getPengaturanJenisAnomali,
  '/pengaturan/threshold': mock.getThresholdList,
  '/pengaturan/hak-akses': mock.getHakAkses,
  '/pengaturan/basemap': mock.getBasemapList,
  '/pengaturan/integrasi': mock.getIntegrasiList,
  '/pemeriksaan': mock.getPemeriksaanQueue,
  '/publik/provinsi': mock.getProvinsiList,
  '/publik/kantor': mock.getKantorList,
  '/publik/ringkasan': mock.getRingkasanPublik,
}

function resolveMock(path, params) {
  if (MOCK_MAP[path]) return MOCK_MAP[path](params)
  if (path.startsWith('/pemeriksaan/')) return mock.getPemeriksaanDetail(path.split('/')[2])
  if (path.startsWith('/perbaikan/')) return mock.getPerbaikanDetail(path.split('/')[2])
  if (path.startsWith('/peta/bidang/')) return mock.getPetaBidangDetail(path.split('/')[3])
  if (path.startsWith('/anomali/')) return mock.getAnomaliDetail(path.split('/')[2])
  if (path.startsWith('/publik/kantor/')) return mock.getKantorDetail(path.split('/')[3])
  return null
}


// Endpoint publik "Peta Sebaran Kantah" (lihat PetaSebaranKantah.jsx &
// LandingBeranda.jsx) SEMUANYA data ASLI dari database (kantah/shp_datasets),
// BUKAN mock — beda dari /publik/provinsi & /publik/kantor lama yang masih
// pakai tabel provinsis/kantor_bpns dummy (lihat komentar routes/api.php).
// SEBELUMNYA daftar ini hanya berisi '/beranda', jadi keempat path di bawah
// selalu jatuh ke resolveMock() (tidak ada mock-nya) -> selalu throw ->
// ditelan .catch(() => {}) di komponen pemanggilnya -> peta & panel ringkasan
// selalu tampil kosong/nol padahal backend & datanya sudah benar.
const ENDPOINT_DATA_ASLI = [
  '/beranda',
  '/publik/sebaran-kantah',
  '/publik/project-markers',
  '/publik/ringkasan-bidang',
  '/publik/project-terbaru',
  '/publik/akurasi-kantah',
  '/publik/sebaran-wilayah',
  '/publik/cari-wilayah',
]

export async function apiGet(path, params = {}) {
  if (ENDPOINT_DATA_ASLI.includes(path)) {
    try {
      // timeout 60 dtk (default axios 6 dtk terlalu pendek untuk endpoint ringkasan data asli)
      const { data } = await http.get(path, { params, timeout: 60 * 1000 })
      return data
    } catch (err) {
      // Fallback ke mock HANYA saat memang belum login (dipakai halaman
      // publik/landing yang mengintip ringkasan tanpa token — endpoint
      // /beranda mewajibkan auth:sanctum). Selain itu (mis. error 500 di
      // backend saat SUDAH login) tetap dilempar apa adanya, supaya
      // dashboard admin tidak diam-diam menampilkan data dummy saat
      // backend sungguhan sedang bermasalah.
      const belumLogin = err?.response?.status === 401
      if (belumLogin) {
        const fallback = resolveMock(path, params)
        if (fallback) return fallback
      }
      throw err
    }
  }

  const fallback = resolveMock(path, params)
  if (fallback) return fallback
  throw new Error(`[DUMMY MODE] Tidak ada data mock untuk endpoint: ${path}`)
}

export async function apiPost(path, payload = {}) {
  // ==================== ORIGINAL API CALL (dinonaktifkan) ====================
  // try {
  //   const { data } = await http.post(path, payload)
  //   return data
  // } catch (err) {
  //   return { message: 'Tersimpan secara lokal (mode demo tanpa backend).', demo: true, payload }
  // }
  // ============================================================================

  // ==================== DUMMY DATA MODE (aktif) ====================
  return { message: 'Tersimpan secara lokal (mode dummy data).', demo: true, payload }
  // ====================================================================
}

export async function apiPut(path, payload = {}) {
  // ==================== ORIGINAL API CALL (dinonaktifkan) ====================
  // try {
  //   const { data } = await http.put(path, payload)
  //   return data
  // } catch (err) {
  //   return { message: 'Perubahan tersimpan secara lokal (mode demo tanpa backend).', demo: true, payload }
  // }
  // ============================================================================

  // ==================== DUMMY DATA MODE (aktif) ====================
  return { message: 'Perubahan tersimpan secara lokal (mode dummy data).', demo: true, payload }
  // ====================================================================
}

/**
 * FITUR IMPOR SHP — selalu memanggil backend Laravel yang sesungguhnya
 * (tidak memakai mode dummy di atas) karena melibatkan pemrosesan file
 * .shp/.dbf yang nyata di server serta penyimpanan file zip aslinya.
 */

/** Daftar semua kategori/kelompok data SHP beserta ringkasannya. */
export async function apiListDataset({ sumber } = {}) {
  // sumber: 'standar' (data sebelum cleansing, shp_features) | 'cleansing' (shp_persil_cleansing)
  // timeout lebih longgar dari default (6 dtk): daftar ini menghitung ringkasan tiap project dari tabel bidang.
  const { data } = await http.get('/impor/dataset', {
    params: sumber === 'cleansing' ? { sumber } : undefined,
    timeout: 2 * 60 * 1000,
  })
  return data.data
}

/** Detail satu kategori: metadata, riwayat upload, dan geojson seluruh fiturnya.
 *  `jenisAnomali` & `statusAnomali` opsional — dipakai dropdown pencarian
 *  jenis anomali & status (Sehat/Anomali) di tabel "Daftar Bidang" (difilter
 *  di backend, bukan di halaman yang sedang tampil saja, jadi total &
 *  paginasi ikut menyesuaikan). */
export async function apiShowDataset(kode, { page, limit, jenisAnomali, statusAnomali, nib, sumber } = {}) {
  // Dataset hasil import besar (ratusan ribu fitur) butuh waktu lebih dari
  // timeout default (6 detik) untuk diambil & diubah jadi GeoJSON, jadi
  // endpoint ini dikasih timeout sendiri yang jauh lebih longgar — sama
  // seperti upload, supaya tidak dianggap "gagal" padahal datanya di database
  // sudah lengkap dan cuma butuh waktu lebih lama untuk ditransfer.
  const params = {}
  if (page) params.page = page
  if (limit) params.limit = limit
  if (jenisAnomali) params.jenis_anomali = jenisAnomali
  // SEBELUMNYA parameter ini tidak pernah ada di sini sama sekali (fungsi
  // hanya mengenal `tingkat`) — akibatnya dropdown status Sehat/Anomali di
  // ImporData.jsx (yang mengirim `statusAnomali`) selalu di-drop di sini,
  // tidak pernah benar-benar sampai ke backend, walau backend
  // (ImporShpController@show) sudah bisa membaca `status_anomali`.
  if (statusAnomali) params.status_anomali = statusAnomali
  // SEBELUMNYA (sama seperti kasus statusAnomali di atas) kotak pencarian
  // "Cari NIB..." di ImporData.jsx sudah mengirim `nib`, tapi fungsi ini
  // belum mengenal parameter tsb sama sekali sehingga selalu ikut di-drop
  // di sini — request yang sampai ke backend tidak pernah membawa `nib`,
  // jadi backend selalu mengembalikan seluruh data tanpa terfilter walau
  // ImporShpController@show sudah bisa membaca & memfilter berdasarkan `nib`.
  if (nib) params.nib = nib
  // 'cleansing' -> baca dari shp_persil_cleansing; selain itu data standar (shp_features).
  if (sumber === 'cleansing') params.sumber = 'cleansing'

  const { data } = await http.get(`/impor/dataset/${kode}`, {
    params,
    timeout: 2 * 60 * 1000, // 2 menit
  })
  return data
}

/** Unggah file .zip (shp/dbf/shx/prj) untuk sebuah kategori (dibuat otomatis bila baru). */
export async function apiUploadShp({ file, kategori, nama, wilayah, kantahId, tujuan }, onUploadProgress) {
  const formData = new FormData()
  formData.append('file', file)
  formData.append('kategori', kategori)
  // Khusus admin: kantah pemilik project (wajib untuk project baru). User kantah
  // tidak perlu mengirim ini — backend selalu memakai kantah miliknya sendiri.
  if (kantahId) formData.append('kantah_id', kantahId)
  // Tujuan impor: 'standar' (-> shp_features) atau 'cleansing' (-> shp_persil_cleansing).
  formData.append('tujuan', tujuan === 'cleansing' ? 'cleansing' : 'standar')
  if (nama) formData.append('nama', nama)
  if (wilayah) formData.append('wilayah', wilayah)

  const { data } = await http.post('/impor/dataset/upload', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
    onUploadProgress,
    // File bisa sampai ~1GB, jadi timeout default (6 detik) tidak cukup.
    // Diberi waktu s.d. 30 menit; 0 berarti tanpa batas jika ingin dihapus sama sekali.
    timeout: 30 * 60 * 1000,
    maxContentLength: Infinity,
    maxBodyLength: Infinity,
  })
  return data
}

/**
 * PETA ADMIN (data asli) & REFERENSI WILAYAH NASIONAL — sama seperti fitur
 * Impor SHP di atas, endpoint-endpoint ini SELALU memanggil backend Laravel
 * sungguhan (bukan mode dummy), karena harus menampilkan data bidang tanah
 * ASLI hasil impor (tabel shp_features) beserta filter wilayah administratif
 * resmi (provinsi -> kabupaten/kota -> kecamatan -> kelurahan/desa).
 */

/**
 * GeoJSON bidang tanah asli (shp_features) se-Indonesia, bisa difilter berjenjang.
 * CATATAN ARSITEKTUR BARU: endpoint ini sekarang mengembalikan ATRIBUT SAJA
 * (field `data`, tanpa geometry) — dipakai untuk tabel/pencarian. Rendering
 * seluruh bidang di peta dilakukan lewat WMS GeoServer (lihat
 * src/api/geoserver.js), bukan lagi lewat fungsi ini.
 */
export async function apiGetPetaBidangNasional(params = {}) {
  const { data } = await http.get('/peta/bidang', { params, timeout: 30 * 1000 })
  return data
}

/** Bounding box (extent) hasil filter saat ini — dipakai untuk fitBounds awal tanpa mengunduh geometry. */
export async function apiGetPetaBidangExtent(params = {}) {
  const { data } = await http.get('/peta/bidang-extent', { params, timeout: 15 * 1000 })
  return data.bbox
}

/**
 * Fallback: satu fitur LENGKAP (geometry + atribut) berdasarkan `id` atau `nib`.
 * Jalur UTAMA untuk kebutuhan ini adalah WFS langsung ke GeoServer
 * (fetchWfsFeature di src/api/geoserver.js) — fungsi ini hanya dipakai kalau
 * GeoServer tidak tersedia.
 */
export async function apiGetPetaBidangSatuan({ id, nib, sumberData } = {}) {
  const params = { id, nib }
  if (sumberData) params.sumber_data = sumberData
  const { data } = await http.get('/peta/bidang-satuan', { params })
  return data
}

/** Tingkat + nilai ukur per jenis anomali untuk satu bidang (popup info bidang). */
export async function apiGetTingkatBidang(id, sumberData) {
  const params = { id }
  if (sumberData) params.sumber_data = sumberData
  const { data } = await http.get('/peta/bidang-tingkat', { params })
  return data
}

/** Daftar layer dasar & legenda untuk halaman Peta admin, TERMASUK konfigurasi koneksi GeoServer (WMS/WFS).
 *  `datasetId` opsional: kalau diisi, jumlah_bidang per jenis anomali dihitung
 *  HANYA dari project (dataset) itu saja (lihat PetaController::layers()) —
 *  dipakai saat pengguna sedang memfilter ke satu project tertentu, supaya
 *  angka di panel "Jenis Anomali" sesuai project yang sedang dilihat.
 *  `kategori` opsional: kode salah satu dari 7 jenis anomali (mis.
 *  "overlap_gap", lihat AnomaliBarChart/Dashboard) — kalau diisi, `sld_body`
 *  yang dikembalikan HANYA berisi warna kategori itu (lihat
 *  App\Support\AnomaliSldBuilder::build()), bukan warna gabungan
 *  (merah/hijau) default. Dipakai supaya warna bidang di peta ikut berubah
 *  sesuai kategori yang diklik user di kartu "Distribusi 7 Kategori Anomali".
 */
/**
 * Bidang tanah (polygon GeoJSON) menurut daftar ID bidang — dipakai menyorot bidang yang
 * terlibat di titik overlap/gap (id_persil_1 & id_persil_2 = `id` di shp_features).
 * Memakai `http` langsung (bukan apiGet): apiGet hanya untuk endpoint terdaftar, sisanya
 * dianggap mode dummy dan melempar error.
 */
export async function apiGetPersilBidang(ids = []) {
  const { data } = await http.get('/impor/persil', { params: { ids } })
  return data
}

export async function apiGetPetaLayers(datasetId, kategori, sumberData) {
  const params = {}
  if (datasetId) params.dataset_id = datasetId
  if (kategori) params.kategori = kategori
  // 'cleansing' | 'sebelum' — dipakai Beranda dan halaman Peta (kosong = sebelum cleansing).
  if (sumberData) params.sumber_data = sumberData
  const { data } = await http.get('/peta/layers', { params, timeout: 60 * 1000 })
  return data
}

/**
 * Ringkasan per project (pin lokasi + jumlah bidang/anomali), sudah
 * ter-isolasi per kantah oleh backend — dipakai tampilan default peta
 * admin (sebelum di-zoom/pilih project) supaya tidak langsung memuat WMS
 * seluruh Indonesia.
 */
export async function apiGetPetaRingkasanProject(sumberData) {
  const { data } = await http.get('/peta/ringkasan-project', {
    params: sumberData ? { sumber_data: sumberData } : {},
    timeout: 30 * 1000,
  })
  return data.data
}

export async function apiGetProvinsiNasional() {
  const { data } = await http.get('/wilayah-nasional/provinsi')
  return data.data
}

export async function apiGetKabupatenKotaNasional(provinsiId) {
  const { data } = await http.get(`/wilayah-nasional/provinsi/${provinsiId}/kabupaten-kota`)
  return data.data
}

export async function apiGetKecamatanNasional(kabupatenKotaId) {
  const { data } = await http.get(`/wilayah-nasional/kabupaten-kota/${kabupatenKotaId}/kecamatan`)
  return data.data
}

export async function apiGetDesaNasional(kecamatanId) {
  const { data } = await http.get(`/wilayah-nasional/kecamatan/${kecamatanId}/desa`)
  return data.data
}

/** Hapus satu kategori beserta seluruh riwayat upload & fiturnya. */
/** Hapus HANYA titik (POINT) satu project — bidang & vektor tidak ikut terhapus. */
export async function apiDeleteTitikDataset(kode, { sumber } = {}) {
  const { data } = await http.delete(`/impor/dataset/${encodeURIComponent(kode)}/titik`, {
    params: sumber === 'cleansing' ? { sumber } : undefined,
  })
  return data
}

/** Hapus HANYA vektor (garis) satu project — bidang & titik tidak ikut terhapus. */
export async function apiDeleteVektorDataset(kode, { sumber } = {}) {
  const { data } = await http.delete(`/impor/dataset/${encodeURIComponent(kode)}/vektor`, {
    params: sumber === 'cleansing' ? { sumber } : undefined,
  })
  return data
}

/** Hapus BANYAK project sekaligus (bulk). `daftarKode` = array kode dataset. */
export async function apiDeleteDatasetBanyak(daftarKode, { sumber } = {}) {
  const { data } = await http.delete('/impor/dataset', {
    data: { kode: daftarKode },
    params: sumber === 'cleansing' ? { sumber } : undefined,
  })
  return data
}

export async function apiDeleteDataset(kode, { sumber } = {}) {
  const { data } = await http.delete(`/impor/dataset/${kode}`, {
    params: sumber === 'cleansing' ? { sumber } : undefined,
  })
  return data
}

/** Unduh ulang file zip SHP asli sebagai Blob (dipakai bersama downloadBlob di komponen). */
export async function apiDownloadUploadZip(uploadId) {
  const { data } = await http.get(`/impor/upload/${uploadId}/download`, { responseType: 'blob' })
  return data
}

/**
 * Unduh shapefile (.zip) satu jenis data project — jenis: 'bidang' | 'titik'.
 * Disusun langsung dari GeoServer oleh backend (tidak ada file yang disimpan di server).
 */
export async function apiDownloadDatasetShp(kode, jenis, { sumber } = {}) {
  const { data } = await http.get(`/impor/dataset/${encodeURIComponent(kode)}/unduh/${jenis}`, {
    responseType: 'blob',
    timeout: 600000,
    params: sumber === 'cleansing' ? { sumber } : undefined,
  })
  return data
}

/**
 * MANAJEMEN KANTAH & MANAJEMEN PENGGUNA — menu baru khusus admin.
 * Sama seperti fitur Impor SHP/Peta/Validator di atas, SELALU memanggil
 * backend Laravel sungguhan (bukan mode dummy), karena mengelola data akun
 * login & kantor pertanahan yang sesungguhnya dipakai isolasi data seluruh
 * aplikasi.
 */

/** Daftar seluruh kantah (kantor pertanahan), + ringkasan jumlah pengguna & project. */
export async function apiListKantah(search = '') {
  const { data } = await http.get('/admin/kantah', { params: search ? { search } : {} })
  return data.data
}

export async function apiCreateKantah(payload) {
  const { data } = await http.post('/admin/kantah', payload)
  return data
}

export async function apiUpdateKantah(id, payload) {
  const { data } = await http.put(`/admin/kantah/${id}`, payload)
  return data
}

export async function apiDeleteKantah(id) {
  const { data } = await http.delete(`/admin/kantah/${id}`)
  return data
}

/** Daftar seluruh akun pengguna dashboard (admin & petugas kantah). */
export async function apiListUsers({ search = '', role = '' } = {}) {
  const { data } = await http.get('/admin/users', { params: { search: search || undefined, role: role || undefined } })
  return data.data
}

export async function apiCreateUser(payload) {
  const { data } = await http.post('/admin/users', payload)
  return data
}

export async function apiUpdateUser(id, payload) {
  const { data } = await http.put(`/admin/users/${id}`, payload)
  return data
}

export async function apiDeleteUser(id) {
  const { data } = await http.delete(`/admin/users/${id}`)
  return data
}

/**
 * FITUR VALIDATOR — cocokkan & validasi anomali bidang antara dua project
 * (checker/shp_features vs validator/shp_features_validasi). Sama seperti
 * fitur Impor SHP & Peta admin, selalu memanggil backend Laravel sungguhan
 * (bukan mode dummy), karena membandingkan data ASLI kedua tabel penyimpanan.
 */

/** Daftar project yang bisa dipilih di dropdown Project A / Project B, lengkap dengan jumlah bidang tiap tabel sumber. */
export async function apiListValidatorDataset() {
  const { data } = await http.get('/validator/dataset')
  return data.data
}

/** Validasi ArcGIS/PostGIS: daftar project + jumlah bidang sebelum/sesudah cleansing. */
export async function apiArcgisDataset() {
  const { data } = await http.get('/validator/arcgis/dataset')
  return data.data
}

/** Validasi ArcGIS: seluruh persil satu project sebagai tabel berkas (1) {dataset, fields, rows}. `sumber`: 'sebelum' | 'cleansing'. */
export async function apiArcgisSistem(dataset, sumber = 'sebelum') {
  const { data } = await http.get('/validator/arcgis/sistem', { params: { dataset, sumber }, timeout: 300000 })
  return data
}

/**
 * Validasi ArcGIS: baca ATRIBUT GeoPackage (.gpkg) di server (tanpa disimpan). Respons: {nama, format, layers, layer, crs,
 * fields, rows posisional}. Shapefile tidak lewat sini (dibaca di browser).
 */
export async function apiArcgisBacaGpkg(file, layer) {
  const fd = new FormData()
  fd.append('file', file)
  if (layer) fd.append('layer', layer)
  const { data } = await http.post('/validator/arcgis/baca-gpkg', fd, { timeout: 30 * 60 * 1000 })
  return data
}

/** Riwayat Validasi ArcGIS: daftar hasil yang pernah disimpan. */
export async function apiArcgisRiwayatList() {
  const { data } = await http.get('/validator/arcgis/riwayat')
  return data.data
}

/** Simpan hasil: `meta` = field teks/angka/objek (objek dikirim sebagai JSON), `blob` = snapshot (gzip). */
export async function apiArcgisRiwayatSimpan(meta, blob) {
  const fd = new FormData()
  Object.entries(meta).forEach(([k, v]) => {
    if (v == null) return
    fd.append(k, typeof v === 'object' ? JSON.stringify(v) : String(v))
  })
  fd.append('data', blob, 'snapshot.json.gz')
  const { data } = await http.post('/validator/arcgis/riwayat', fd, { timeout: 30 * 60 * 1000 })
  return data.data
}

/** Buka satu riwayat: { meta, snapshot }. Isi snapshot datang terkompres (browser membukanya otomatis). */
export async function apiArcgisRiwayatBuka(id) {
  const [m, d] = await Promise.all([
    http.get(`/validator/arcgis/riwayat/${id}`),
    http.get(`/validator/arcgis/riwayat/${id}/data`, { timeout: 30 * 60 * 1000 }),
  ])
  return { meta: m.data.data, snapshot: d.data }
}

export async function apiArcgisRiwayatHapus(id) {
  const { data } = await http.delete(`/validator/arcgis/riwayat/${id}`)
  return data
}

/** Bandingkan dua project (kode dataset). `opsi`: { status, jenisAnomali, search, page, perPage }. */
export async function apiBandingkanValidator(kodeA, kodeB, opsi = {}) {
  const { data } = await http.get('/validator/bandingkan', {
    params: {
      kode_a: kodeA,
      kode_b: kodeB,
      status: opsi.status || undefined,
      jenis_anomali: opsi.jenisAnomali || undefined,
      search: opsi.search || undefined,
      page: opsi.page || undefined,
      per_page: opsi.perPage || undefined,
    },
    timeout: 60 * 1000,
  })
  return data
}

/**
 * "4. Hasil Analitik Validasi" (confusion matrix TP/FP/FN/TN + accuracy/
 * precision/recall/F1/Kappa/MCC, keseluruhan & per jenis anomali).
 * Dihitung oleh microservice Python (lihat ValidatorController::analitik()
 * & ValidasiAnomaliService::hitungAnalitikValidator()) — TIDAK ADA
 * fallback perhitungan lokal, jadi request ini akan gagal (503) kalau
 * paradigma-api sedang tidak menyala.
 */
export async function apiAnalitikValidator(kodeA, kodeB, ambangGeometri) {
  const { data } = await http.get('/validator/analitik', {
    params: {
      kode_a: kodeA,
      kode_b: kodeB,
      ambang_geometri: ambangGeometri || undefined,
    },
    timeout: 120 * 1000,
  })
  return data
}

/**
 * "Riwayat Validasi" — daftar hasil validasi (menu Validator) yang sudah
 * pernah dijalankan & direkap otomatis ke database tiap kali GET
 * /validator/analitik berhasil (lihat ValidatorController::simpanRiwayat()).
 * Diisolasi per kantah sama seperti dataset lain.
 */
export async function apiRiwayatValidator({ page, perPage, kodeA, kodeB } = {}) {
  const { data } = await http.get('/validator/riwayat', {
    params: {
      page: page || undefined,
      per_page: perPage || undefined,
      kode_a: kodeA || undefined,
      kode_b: kodeB || undefined,
    },
  })
  return data
}

/** Detail satu baris riwayat validasi (ringkasan + confusion matrix lengkap yang tersimpan). */
export async function apiRiwayatValidatorShow(id) {
  const { data } = await http.get(`/validator/riwayat/${id}`)
  return data
}

/** Hapus satu baris riwayat validasi (tombol hapus di modal "Riwayat Validasi"). */
export async function apiRiwayatValidatorDestroy(id) {
  const { data } = await http.delete(`/validator/riwayat/${id}`)
  return data
}

/**
 * "Hasil Survei Lapangan" (Opsi B validasi) — kirim CSV hasil konfirmasi
 * lapangan (nib,lat,lon,jenis_anomali_diklaim,status_lapangan,catatan) ke
 * POST /validasi/lapangan. Backend meneruskannya ke paradigma-api
 * (ValidasiAnomaliService::analyzeLapangan) yang menghitung overall
 * accuracy + precision per jenis anomali beserta confidence interval
 * (Wilson) — TIDAK dihitung ulang di sini, hanya cadangan lokal kalau
 * request ini gagal (lihat SurveiLapangan.jsx).
 */
export async function apiSurveiLapangan(surveyFile, confidenceLevel = 0.95) {
  const formData = new FormData()
  formData.append('survey_file', surveyFile)
  formData.append('confidence_level', String(confidenceLevel))

  const { data } = await http.post('/validasi/lapangan', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
    timeout: 60 * 1000,
  })
  return data
}

export default http
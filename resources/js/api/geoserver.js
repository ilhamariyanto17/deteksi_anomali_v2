import { namaOverlapGap } from '../utils/overlapGap.js'
import L from 'leaflet'

/**
 * Helper untuk berkomunikasi LANGSUNG dari browser ke GeoServer (WMS & WFS),
 * menggantikan pendekatan lama yang mengambil seluruh GeoJSON bidang tanah
 * lewat backend Laravel.
 *
 * Konfigurasi (base_url, workspace, layer) TIDAK di-hardcode di sini — selalu
 * diambil dari backend lewat GET /api/peta/layers (field `geoserver`), supaya
 * satu sumber kebenaran & mudah diubah tanpa redeploy frontend. Lihat
 * pemakaian di pages/admin/Peta.jsx & pages/admin/ImporData.jsx.
 *
 * - WMS (Web Map Service): dipakai sebagai layer RASTER utama yang
 *   menampilkan SELURUH bidang tanah sekaligus (via <WMSTileLayer>) — server
 *   yang menggambar, browser cuma menampilkan tile gambar. Ini yang membuat
 *   tampilan tetap ringan walau datanya ratusan ribu/jutaan bidang.
 * - WFS (Web Feature Service): dipakai HANYA untuk mengambil satu (atau
 *   sedikit) fitur beserta geometrinya, mis. saat pengguna klik polygon di
 *   peta atau memilih baris di tabel — supaya peta bisa fitBounds/flyTo &
 *   menyorot (highlight) bidang tsb.
 */

/** Escape nilai literal string untuk dipakai di dalam CQL_FILTER (menggandakan tanda kutip tunggal). */
function escapeCql(value) {
  return String(value).replace(/'/g, "''")
}

/**
 * Label manusiawi per kode jenis anomali — SENGAJA disalin persis dari
 * `ShpFeature::LABEL_JENIS_ANOMALI` di backend (satu-satunya tempat lain yang
 * tahu pemetaan ini). Dibutuhkan di sini karena fitur yang datang LANGSUNG
 * dari GeoServer (WMS GetFeatureInfo / WFS GetFeature) hanya punya kolom
 * mentah `jenis_anomali` (disimpan sbg teks JSON, mis. '["luas_tdk_sesuai_su"]')
 * — TIDAK ikut field turunan `jenis_anomali_label` yang biasanya dihitung
 * Laravel di toAtributArray()/toGeoJsonFeature(). Tanpa normalisasi ini,
 * komponen <JenisAnomaliBadge> (yang membaca `jenis_anomali_label`) akan
 * selalu mengira fitur itu "Sehat", padahal datanya ada.
 */
const LABEL_JENIS_ANOMALI = {
  overlap_gap: 'Overlap-gap',
  non_bidang: 'Non Bidang',
  luar_adm: 'Di luar ADM',
  bidang_tdk_tepat: 'Bidang tidak tepat',
  luas_tdk_sesuai_su: 'Luas tidak sesuai SU',
  bentuk_tdk_seragam: 'Bentuk bidang seragam tidak sesuai',
  luas_tdk_wajar: 'Luas bidang tidak wajar',
}

/**
 * Menormalkan properti satu GeoJSON Feature yang datang LANGSUNG dari
 * GeoServer supaya bentuknya konsisten dengan yang dihasilkan Laravel
 * (`/peta/bidang`, `/peta/bidang-satuan`): kolom `jenis_anomali` (teks JSON
 * mentah dari GeoServer) di-parse jadi array kode, lalu ditambahkan
 * `jenis_anomali_label` (array label manusiawi) — dipakai <JenisAnomaliBadge>
 * & popup peta. Aman dipanggil berulang (tidak error kalau propertinya sudah
 * berbentuk array/sudah tidak ada).
 */
function normalizeFeatureProperties(feature) {
  if (!feature?.properties) return feature

  let kodeList = feature.properties.jenis_anomali
  if (typeof kodeList === 'string') {
    try {
      kodeList = JSON.parse(kodeList)
    } catch {
      kodeList = kodeList ? [kodeList] : []
    }
  }
  kodeList = Array.isArray(kodeList) ? kodeList : []

  return {
    ...feature,
    properties: {
      ...feature.properties,
      jenis_anomali: kodeList,
      jenis_anomali_label: kodeList.map((kode) => (kode === 'overlap_gap'
        ? namaOverlapGap(feature.properties.overlap_ga)
        : LABEL_JENIS_ANOMALI[kode] ?? kode)),
    },
  }
}

/**
 * Membangun props siap-pakai untuk komponen <WMSTileLayer> react-leaflet.
 * `cqlFilter` opsional (mis. "dataset_id=3") membatasi bidang yang dirender
 * hanya milik satu dataset/kategori tertentu (dipakai di halaman Impor Data).
 *
 * `geoserverConfig.sld_body`, kalau ada (dikirim backend, lihat
 * ImporShpController::show() & App\Support\AnomaliSldBuilder), otomatis
 * disisipkan sebagai parameter WMS `sld_body` — inilah yang membuat polygon
 * di-render GeoServer dengan warna per 7 jenis anomali TANPA perlu style
 * tersimpan di dashboard GeoServer. Kalau field ini tidak ada/kosong (mis.
 * layer lama sebelum fitur ini ditambahkan), GeoServer otomatis pakai
 * default style layer tsb seperti biasa.
 */
export function buildWmsLayerProps(geoserverConfig, { cqlFilter } = {}) {
  if (!geoserverConfig?.base_url || !geoserverConfig?.layer_qualified) return null

  return {
    url: `${geoserverConfig.base_url}/${geoserverConfig.workspace}/wms`,
    layers: geoserverConfig.layer_qualified,
    format: 'image/png',
    transparent: true,
    version: '1.1.0',
    ...(cqlFilter ? { cql_filter: cqlFilter } : {}),
    ...(geoserverConfig.sld_body ? { sld_body: geoserverConfig.sld_body } : {}),
  }
}

/**
 * Mengambil SATU fitur lengkap (geometry + atribut) dari GeoServer lewat WFS
 * GetFeature, difilter berdasarkan `id` ATAU `nib` lewat CQL_FILTER.
 * Mengembalikan GeoJSON Feature, atau null kalau tidak ditemukan.
 */
export async function fetchWfsFeature(geoserverConfig, { id, nib } = {}) {
  if (!geoserverConfig?.base_url || !geoserverConfig?.layer_qualified) return null
  if (id == null && !nib) return null

  // `id` sekarang berupa string (ID dari file SHP, bukan lagi angka
  // auto-increment — lihat migrasi ubah_id_shp_features_jadi_string di
  // backend), jadi harus di-quote sebagai literal string CQL, bukan
  // dikonversi Number() seperti sebelumnya.
  const filter = id != null ? `id='${escapeCql(id)}'` : `nib='${escapeCql(nib)}'`

  const params = new URLSearchParams({
    service: 'WFS',
    version: '2.0.0',
    request: 'GetFeature',
    typeName: geoserverConfig.layer_qualified,
    outputFormat: 'application/json',
    srsName: 'EPSG:4326',
    CQL_FILTER: filter,
  })

  const url = `${geoserverConfig.base_url}/${geoserverConfig.workspace}/wfs?${params.toString()}`
  const res = await fetch(url)
  if (!res.ok) throw new Error(`WFS GetFeature gagal (${res.status})`)

  const data = await res.json()
  return normalizeFeatureProperties(data?.features?.[0] ?? null)
}

/**
 * Mengambil beberapa fitur (geometry + atribut) sekaligus lewat WFS,
 * difilter dengan CQL_FILTER apa pun (mis. "dataset_id=3"). Dipakai saat
 * jumlah fitur yang perlu di-highlight/di-fitBounds lebih dari satu, tapi
 * tetap jauh lebih sedikit dari total data (bukan pengganti WMS).
 */
export async function fetchWfsFeatures(geoserverConfig, { cqlFilter, maxFeatures = 500 } = {}) {
  if (!geoserverConfig?.base_url || !geoserverConfig?.layer_qualified) return { type: 'FeatureCollection', features: [] }

  const params = new URLSearchParams({
    service: 'WFS',
    version: '2.0.0',
    request: 'GetFeature',
    typeName: geoserverConfig.layer_qualified,
    outputFormat: 'application/json',
    srsName: 'EPSG:4326',
    count: String(maxFeatures),
    ...(cqlFilter ? { CQL_FILTER: cqlFilter } : {}),
  })

  const url = `${geoserverConfig.base_url}/${geoserverConfig.workspace}/wfs?${params.toString()}`
  const res = await fetch(url)
  if (!res.ok) throw new Error(`WFS GetFeature gagal (${res.status})`)

  const data = await res.json()
  return { ...data, features: (data?.features ?? []).map(normalizeFeatureProperties) }
}

/**
 * Identifikasi bidang tanah pada satu titik (klik ATAU hover) di peta lewat
 * WMS GetFeatureInfo — dipakai sebagai pengganti event klik langsung pada
 * layer GeoJSON (yang dulu ada di browser). `map` adalah instance peta
 * Leaflet, `latlng` titik yang diperiksa.
 *
 * `cqlFilter` (opsional) — SENGAJA disamakan dengan CQL_FILTER yang lagi
 * dipakai <WMSTileLayer> (mis. filter jenis anomali/project aktif). Tanpa
 * ini, GetFeatureInfo bisa "menemukan" bidang yang sebenarnya TIDAK sedang
 * digambar di tile (karena tersaring filter) — bikin klik/hover terasa aktif
 * di titik yang piksel-nya sebenarnya kosong/transparan di peta.
 *
 * `signal` (opsional) — AbortSignal supaya pengecekan hover yang sudah usang
 * (mis. kursor sudah pindah sebelum request lama selesai) bisa dibatalkan.
 */
function bersihkan(teks) {
  return String(teks).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 300)
}

export async function fetchWmsFeatureInfo(geoserverConfig, map, latlng, { cqlFilter, signal, buffer } = {}) {
  if (!geoserverConfig?.base_url || !geoserverConfig?.layer_qualified) return null

  const size = map.getSize()
  const point = map.latLngToContainerPoint(latlng, map.getZoom())
  const bounds = map.getBounds()

  // BBOX SENGAJA dalam EPSG:3857 (sama dengan proyeksi tile Leaflet), BUKAN
  // EPSG:4326: di 4326 pemetaan piksel -> koordinat linear, padahal Leaflet
  // berproyeksi Mercator, sehingga klik bisa meleset dari bidang yang tampak.
  const crs = map.options.crs || L.CRS.EPSG3857
  const nw = crs.project(bounds.getNorthWest())
  const se = crs.project(bounds.getSouthEast())

  const buatParams = (denganSld) => new URLSearchParams({
    service: 'WMS',
    version: '1.1.0',
    request: 'GetFeatureInfo',
    layers: geoserverConfig.layer_qualified,
    query_layers: geoserverConfig.layer_qualified,
    styles: '',
    info_format: 'application/json',
    feature_count: '1',
    srs: 'EPSG:3857',
    bbox: [nw.x, se.y, se.x, nw.y].join(','),
    width: String(size.x),
    height: String(size.y),
    x: String(Math.round(point.x)),
    y: String(Math.round(point.y)),
    ...(cqlFilter ? { CQL_FILTER: cqlFilter } : {}),
    // Style yang dipakai GetMap (tile) ikut dikirim supaya hit-test GeoServer
    // sama dengan yang tampak di layar.
    ...(denganSld && geoserverConfig.sld_body ? { sld_body: geoserverConfig.sld_body } : {}),
    // `buffer` (piksel) memperluas area pencarian — untuk layer titik/garis.
    ...(buffer ? { buffer: String(buffer) } : {}),
  })

  const ambil = async (denganSld) => {
    const url = `${geoserverConfig.base_url}/${geoserverConfig.workspace}/wms?${buatParams(denganSld).toString()}`
    const res = await fetch(url, { signal })
    const teks = await res.text()
    if (!res.ok) throw new Error(`HTTP ${res.status}: ${bersihkan(teks)}`)
    // GeoServer bisa membalas HTTP 200 tetapi isinya XML ServiceException.
    try {
      return JSON.parse(teks)
    } catch {
      throw new Error(bersihkan(teks))
    }
  }

  let data
  try {
    data = await ambil(true)
  } catch (err) {
    // Klik dibatalkan user, atau memang tidak ada SLD -> tidak perlu diulang.
    if (err?.name === 'AbortError' || !geoserverConfig.sld_body) throw err
    // Ulangi TANPA sld_body (mis. SLD ditolak / URL terlalu panjang).
    data = await ambil(false)
  }
  return normalizeFeatureProperties(data?.features?.[0] ?? null)
}
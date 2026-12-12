import {
  MapContainer, TileLayer, WMSTileLayer, GeoJSON, ScaleControl, Rectangle,
  Marker, Popup, useMap, useMapEvents,
} from 'react-leaflet'
import { useEffect, useMemo, useState, useRef } from 'react'
import L from 'leaflet'
import { Layers as LayersIcon, X as XIcon, Hexagon, MapPin, Minus as MinusIcon } from 'lucide-react'
import { formatArea } from '../utils/format.js'
import { fetchWmsFeatureInfo } from '../api/geoserver.js'
import { apiGetPersilBidang, apiGetTingkatBidang } from '../api/client.js'

// Sama persis dengan skema warna default di backend (lihat
// App\Support\AnomaliSldBuilder::WARNA_ANOMALI / WARNA_SEHAT): tampilan
// pertama di peta cukup 2 warna, tidak dibedakan per tingkat keparahan lagi.
const WARNA_ANOMALI = '#EF4444'
const WARNA_SEHAT = '#22C55E'

function styleFeature(feature) {
  const isAnomali = feature.properties?.status_anomali === 'anomali'
  return {
    color: isAnomali ? WARNA_ANOMALI : WARNA_SEHAT,
    weight: isAnomali ? 2 : 1.4,
    fillColor: isAnomali ? WARNA_ANOMALI : WARNA_SEHAT,
    fillOpacity: isAnomali ? 0.28 : 0.12,
    dashArray: isAnomali ? '4 3' : null,
  }
}

/** Gaya outline untuk satu bidang yang sedang disorot (hasil klik baris/identify). */
function styleHighlight() {
  return {
    color: '#2563EB',
    weight: 3,
    fillColor: '#2563EB',
    fillOpacity: 0.15,
  }
}

function popupHtml(p = {}) {
  const wilayah = [p.kelurahan || p.desa_kelurahan, p.kecamatan].filter(Boolean).join(', ')
  const angka = (v) => (v !== null && v !== undefined && v !== '' && !Number.isNaN(Number(v)))
  const baris = (label, nilai) =>
    nilai === null || nilai === undefined || nilai === ''
      ? ''
      : `<tr><td style="color:#64748B;padding:1px 8px 1px 0;white-space:nowrap;vertical-align:top">${label}</td><td style="font-weight:500;padding:1px 0">${nilai}</td></tr>`

  const luasPeta = p.luas_geometri ?? p.luas_peta
  const isAnomali = p.status_anomali === 'anomali'
  const daftarJenis = Array.isArray(p.jenis_anomali_label) ? p.jenis_anomali_label : []
  const jenisTeks = daftarJenis
    .map((l) => esc(l))
    .join(', ')

  const status = isAnomali
    ? `<span style="color:#DC2626;font-weight:600">${jenisTeks || 'Anomali'}</span>`
    : '<span style="color:#16A34A;font-weight:600">Non-Anomali</span>'

  return `<div style="font-size:12px;line-height:1.5;min-width:190px;max-width:260px">
    <div style="font-weight:700;font-size:13px;margin-bottom:2px">NIB: ${esc(p.nib || '-')}</div>
    <table style="border-collapse:collapse">
      ${baris('Pemilik', p.pemilik ? esc(p.pemilik) : '')}
      ${baris('Wilayah', wilayah ? esc(wilayah) : '')}
      ${baris('Tipe Hak', p.tipe_hak ? esc(p.tipe_hak) : '')}
      ${baris('Tipe Produk', p.tipe_produk ? esc(p.tipe_produk) : '')}
      ${baris('Tahun', p.tahun ? esc(p.tahun) : '')}
      ${baris('Luas Tertulis', angka(p.luas_tertulis) ? formatArea(Number(p.luas_tertulis)) : '')}
      ${baris('Luas Peta', angka(luasPeta) ? formatArea(Number(luasPeta)) : '')}
      ${baris('Luas SU', angka(p.luas_su) ? formatArea(Number(p.luas_su)) : '')}
      ${baris('Selisih', angka(p.selisih_luas) ? `${formatArea(Number(p.selisih_luas))}${angka(p.selisih_persen) ? ` (${Number(p.selisih_persen).toFixed(2).replace('.', ',')}%)` : ''}` : '')}
      ${baris('Status', status)}
          </table>
  </div>`
}

const WARNA_TINGKAT = {
  berat: '#DC2626', tinggi: '#DC2626',
  sedang: '#D97706',
  ringan: '#16A34A', rendah: '#16A34A',
}
// Istilah seragam dengan modul Penilaian: nilai kolom lama tinggi/rendah ditampilkan sebagai Berat/Ringan.
const LABEL_TINGKAT = { tinggi: 'Berat', sedang: 'Sedang', rendah: 'Ringan', berat: 'Berat', ringan: 'Ringan' }

function tingkatBadgeHtml(tingkat, label) {
  const kunci = String(tingkat ?? '').toLowerCase()
  const teks = label || LABEL_TINGKAT[kunci]
  if (!teks) return ''
  const warna = WARNA_TINGKAT[kunci] ?? '#64748B'
  return `<span style="color:${warna};font-weight:600">${esc(teks)}</span>`
}

/** Tingkat keparahan per jenis anomali yang bisa dihitung, mis. "Overlap-gap: Sedang · tumpang 10% · 12 m²". */
function tingkatRingkasHtml(d) {
  const items = (Array.isArray(d?.items) ? d.items : []).filter((it) => it.tingkat)
  if (!items.length) return '' // tidak ada angka yang bisa dihitung -> tidak menampilkan tingkat apa pun
  const baris = items.map((it) => `
    <div style="margin-top:2px">
      <span style="color:#64748B">${esc(it.label)}:</span>
      ${tingkatBadgeHtml(it.tingkat, it.tingkat_label)}${it.metrik_ringkas && it.kode !== 'luas_tdk_sesuai_su' ? ` &middot; <span style="font-weight:500">${esc(it.metrik_ringkas)}</span>` : ''}
    </div>`).join('')
  return `<div style="margin-top:6px;padding-top:5px;border-top:1px solid #E2E8F0;font-size:12px;line-height:1.45">
    <div style="font-weight:700">Tingkat keparahan</div>${baris}
  </div>`
}

/** Popup untuk satu titik pendukung (overlap/gap) hasil GetFeatureInfo layer shp_titik. */
/** Meng-escape teks dari atribut file SHP sebelum disisipkan ke HTML popup (mencegah HTML/script dari isi DBF ikut dieksekusi). */
function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]))
}

function popupTitikHtml(p = {}) {
  const jenis = String(p.jenis || '').toLowerCase()
  const warna = jenis === 'overlap' ? '#DC2626' : jenis === 'gap' ? '#D97706' : '#475569'
  const label = jenis === 'overlap' ? 'Titik Overlap' : jenis === 'gap' ? 'Titik Gap' : 'Titik'
  return `<div style="font-size:12px;line-height:1.5">
    <b style="color:${warna}">${label}</b><br/>
    ${p.anomali_id ? `ID Anomali: ${esc(p.anomali_id)}<br/>` : ''}
    ${p.id_blok ? `Blok: ${esc(p.id_blok)}<br/>` : ''}
    ${p.id_persil_1 ? `Persil 1: ${esc(p.id_persil_1)}<br/>` : ''}
    ${p.id_persil_2 ? `Persil 2: ${esc(p.id_persil_2)}<br/>` : ''}
    ${p.luas != null && p.luas !== '' ? `Luas: ${formatArea(Number(p.luas))}<br/>` : ''}
    ${p.perbaikan ? `Perbaikan: ${esc(p.perbaikan)}<br/>` : ''}
  </div>`
}

/** Popup untuk satu vektor pendukung (garis) hasil GetFeatureInfo layer shp_vektor. */
function popupVektorHtml(p = {}) {
  return `<div style="font-size:12px;line-height:1.5">
    <b style="color:#7C3AED">Vektor (Garis)</b><br/>
    ${p.vp_id ? `VP ID: ${esc(p.vp_id)}<br/>` : ''}
    ${p.id_blok ? `Blok: ${esc(p.id_blok)}<br/>` : ''}
    ${p.id_fitur ? `ID: ${esc(p.id_fitur)}<br/>` : ''}
  </div>`
}

/** Melacak posisi kursor & viewport peta utama, dilaporkan ke komponen induk. */
function MapTracker({ onMouseMove, onViewChange }) {
  const map = useMap()

  useMapEvents({
    mousemove: (e) => onMouseMove?.(e.latlng),
    moveend: () => onViewChange?.(map.getCenter(), map.getBounds(), map.getZoom()),
    zoomend: () => onViewChange?.(map.getCenter(), map.getBounds(), map.getZoom()),
  })

  return null
}

/**
 * Menggerakkan peta (flyTo) ke koordinat `focus` setiap kali berubah — dipakai
 * supaya klik baris di tabel/daftar bidang langsung mengarahkan peta ke lokasi
 * data tsb, bukan cuma menampilkan panel detail di samping.
 */
function FlyToFocus({ focus }) {
  const map = useMap()

  useEffect(() => {
    if (!focus || focus.lat == null || focus.lng == null) return
    map.flyTo([focus.lat, focus.lng], Math.max(map.getZoom(), focus.zoom ?? 17), { duration: 0.8 })
  }, [focus, map])

  return null
}

/**
 * Menyesuaikan viewport peta (fitBounds) ke seluruh data GeoJSON begitu data
 * baru selesai dimuat — supaya pengguna TIDAK perlu geser/zoom manual dulu
 * untuk menemukan lokasi data (mis. setelah impor SHP atau ganti filter
 * wilayah), peta langsung menampilkan cakupan datanya begitu tampil.
 * Dilewati kalau geojson kosong (biar tetap di tampilan default/nasional).
 */
function FitToData({ geojson, enabled, padding }) {
  const map = useMap()

  useEffect(() => {
    if (!enabled || !geojson?.features?.length) return
    try {
      const layer = L.geoJSON(geojson)
      const bounds = layer.getBounds()
      if (bounds.isValid()) {
        map.fitBounds(bounds, { padding: padding ?? [24, 24], maxZoom: 17 })
      }
    } catch {
      // Data geometri kosong/tidak valid — biarkan viewport peta apa adanya.
    }
    // Sengaja hanya bergantung pada "identitas" data (jumlah fitur + fitur
    // pertama), bukan referensi objek geojson yang bisa berubah tiap render
    // tanpa datanya benar-benar berbeda.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [geojson?.features?.length, geojson?.features?.[0]?.properties?.id, map, enabled])

  return null
}

/**
 * Versi fitBounds untuk arsitektur WMS/WFS: cakupan data dihitung di backend
 * lewat PostGIS ST_Extent (bukan dari geometry di browser), datang sebagai
 * `{ minx, miny, maxx, maxy }` dalam derajat WGS84. Dipakai halaman admin
 * (Peta & Impor Data) supaya peta langsung fit ke cakupan hasil filter/dataset
 * begitu bbox-nya siap, tanpa perlu mengunduh geometry satu-satu.
 */
function FitToBbox({ bbox, enabled, padding }) {
  const map = useMap()

  useEffect(() => {
    if (!enabled || !bbox) return
    const { minx, miny, maxx, maxy } = bbox
    if ([minx, miny, maxx, maxy].some((v) => v == null || Number.isNaN(v))) return
    try {
      const bounds = L.latLngBounds([miny, minx], [maxy, maxx])
      if (bounds.isValid()) {
        map.fitBounds(bounds, { padding: padding ?? [24, 24], maxZoom: 17 })
      }
    } catch {
      // bbox tidak valid — biarkan viewport peta apa adanya.
    }
  }, [bbox?.minx, bbox?.miny, bbox?.maxx, bbox?.maxy, map, enabled])

  return null
}

// Jeda debounce (ms) sebelum mengecek ada/tidaknya bidang tanah di posisi
// kursor saat ini — mencegah satu request WMS GetFeatureInfo per piksel yang
// dilewati mouse (bisa ratusan request/detik kalau tanpa jeda ini).
const HOVER_DEBOUNCE_MS = 120

/**
 * Menangani klik & hover di peta untuk "Identifikasi" bidang tanah lewat WMS
 * GetFeatureInfo (menggantikan klik langsung pada layer GeoJSON di browser,
 * karena data bidang tanah sekarang dirender sebagai raster WMS, bukan lagi
 * vector GeoJSON yang di-render React-Leaflet).
 *
 * Kursor HANYA berubah jadi "pointer" (menandakan bisa diklik) saat memang
 * sedang berada tepat di atas sebuah bidang tanah yang nyata di WMS —
 * dicek lewat GetFeatureInfo yang di-debounce tiap kali mouse bergerak.
 * Di posisi kosong (tidak ada bidang, atau ada tapi tersaring filter aktif)
 * kursor tetap default, TIDAK berpura-pura bisa diklik.
 *
 * Saat fitur ditemukan (klik): `onIdentify` menerima GeoJSON Feature lengkap
 * (dipakai untuk menyorot/highlight bentuknya di peta), dan `onFeatureClick`
 * menerima atributnya saja (dipakai panel detail/tabel di sisi kanan).
 */
function IdentifyOnClick({
  geoserverConfig, cqlFilter,
  // Layer KEDUA (validator, tabel shp_features_validasi) — SEBELUMNYA
  // komponen ini hanya pernah menerima & mengecek SATU config (checker),
  // jadi begitu WMS layer validasi juga dirender di peta (lihat wmsConfigValidasi
  // di MapView), klik/hover pada bidang yang HANYA ada di shp_features_validasi
  // selalu dilaporkan "tidak ada bidang tanah di titik ini" — padahal
  // bidangnya memang tampil sebagai tile WMS, cuma tidak pernah dicek lewat
  // GetFeatureInfo. Sekarang: coba layer checker dulu, kalau kosong baru
  // coba layer validator, di titik/koordinat yang SAMA persis.
  geoserverConfigValidasi, cqlFilterValidasi,
  // Layer titik pendukung (shp_titik) — dicek PERTAMA (titik digambar di atas
  // polygon) dengan buffer piksel supaya mudah diklik.
  geoserverConfigTitik, cqlFilterTitik,
  // Layer vektor pendukung (shp_vektor: garis) — dicek SETELAH titik & SEBELUM polygon
  // (garis digambar di atas polygon), dengan buffer piksel supaya mudah diklik.
  geoserverConfigVektor, cqlFilterVektor,
  enabled, onIdentify, onFeatureClick, onPersilTitik,
  sumberData, // 'cleansing' | 'sebelum' — lihat prop sumberData di MapView
}) {
  const map = useMap()
  const [loading, setLoading] = useState(false)
  const [hovering, setHovering] = useState(false)
  const hoverTimerRef = useRef(null)
  const hoverAbortRef = useRef(null)
  // Token naik tiap gerakan mouse baru — dipakai membuang hasil pengecekan
  // hover yang sudah usang (mis. kursor sudah pindah sebelum request lama
  // selesai) tanpa perlu bergantung ke AbortController saja (beberapa
  // lingkungan fetch/mock tidak selalu menghormati `signal`).
  const hoverTokenRef = useRef(0)

  const adaGeoserver = Boolean(geoserverConfig || geoserverConfigValidasi || geoserverConfigTitik || geoserverConfigVektor)

  const batalkanHoverPending = () => {
    if (hoverTimerRef.current) { clearTimeout(hoverTimerRef.current); hoverTimerRef.current = null }
    if (hoverAbortRef.current) { hoverAbortRef.current.abort(); hoverAbortRef.current = null }
  }

  /** Coba layer checker dulu; kalau tidak ketemu (null), baru coba layer validator. */
  const cariFitur = async (latlng, opts = {}) => {
    if (geoserverConfigTitik) {
      const titik = await fetchWmsFeatureInfo(geoserverConfigTitik, map, latlng, { cqlFilter: cqlFilterTitik, buffer: 10, ...opts })
      if (titik) return { ...titik, __titik: true }
    }
    if (geoserverConfigVektor) {
      const vektor = await fetchWmsFeatureInfo(geoserverConfigVektor, map, latlng, { cqlFilter: cqlFilterVektor, buffer: 8, ...opts })
      if (vektor) return { ...vektor, __vektor: true }
    }
    if (geoserverConfig) {
      const fitur = await fetchWmsFeatureInfo(geoserverConfig, map, latlng, { cqlFilter, ...opts })
      if (fitur) return fitur
    }
    if (geoserverConfigValidasi) {
      return fetchWmsFeatureInfo(geoserverConfigValidasi, map, latlng, { cqlFilter: cqlFilterValidasi, ...opts })
    }
    return null
  }

  useMapEvents({
    click: async (e) => {
      if (!enabled || !adaGeoserver) return
      batalkanHoverPending()
      setLoading(true)
      // Popup "memuat..." langsung muncul di titik klik supaya ada respons
      // instan (WMS GetFeatureInfo perlu bulak-balik ke server, tidak instan).
      const popup = L.popup({ closeButton: true })
        .setLatLng(e.latlng)
        .setContent('<div style="font-size:12px;color:#64748B">Memuat info bidang&hellip;</div>')
        .openOn(map)
      try {
        const feature = await cariFitur(e.latlng)
        // Kalau popup sudah ditutup pengguna sebelum request selesai, tidak
        // perlu lanjut mengisi kontennya.
        if (!map.hasLayer(popup)) return
        if (feature?.__titik) {
          // Titik pendukung: cukup popup (tidak menyorot polygon / mengisi panel detail bidang).
          const propTitik = feature.properties ?? {}
          popup.setContent(popupTitikHtml(propTitik))
          // Sorot bidang tanah yang terlibat di titik ini (id_persil_1 & id_persil_2 =
          // id bidang di shp_features). Hasilnya dilaporkan ke MapView (onPersilTitik).
          // Dicocokkan langsung lewat ID persil yang tampil di popup (tidak bergantung pada id titik).
          const idPersil = [propTitik.id_persil_1, propTitik.id_persil_2]
            .map((v) => String(v ?? '').trim())
            .filter(Boolean)
          if (idPersil.length) {
            apiGetPersilBidang(idPersil)
              .then((fc) => {
                const ada = Array.isArray(fc?.features) && fc.features.length > 0
                onPersilTitik?.(ada ? fc : null)
                if (!map.hasLayer(popup)) return
                const hilang = fc?.ids_tidak_ditemukan ?? []
                const info = (ada
                  ? `<div style="margin-top:4px;color:#2563EB;font-size:11px">${fc.features.length} bidang tanah disorot di peta</div>`
                  : '<div style="margin-top:4px;color:#64748B;font-size:11px">Bidang tanah untuk titik ini tidak ditemukan.</div>')
                  + (hilang.length
                    ? `<div style="color:#DC2626;font-size:11px">ID tidak ditemukan: ${hilang.map(esc).join(', ')}</div>`
                    : '')
                popup.setContent(popupTitikHtml(propTitik) + info)
              })
              .catch((err) => {
                console.error('[Persil titik] gagal memuat bidang:', err)
                onPersilTitik?.(null)
                if (map.hasLayer(popup)) {
                  popup.setContent(popupTitikHtml(propTitik) + '<div style="margin-top:4px;color:#DC2626;font-size:11px">Gagal memuat bidang tanah titik ini.</div>')
                }
              })
          } else {
            onPersilTitik?.(null)
          }
        } else if (feature?.__vektor) {
          // Vektor pendukung (garis): cukup popup, sama seperti titik.
          popup.setContent(popupVektorHtml(feature.properties ?? {}))
          onPersilTitik?.(null)
        } else if (feature) {
          const propBidang = feature.properties ?? {}
          popup.setContent(popupHtml(propBidang))
          onPersilTitik?.(null)
          onIdentify?.(feature)
          onFeatureClick?.(feature.properties ?? feature)
          // Tingkat per jenis anomali dimuat menyusul (perlu hitung irisan geometri), hanya untuk bidang anomali.
          if (propBidang.id && propBidang.status_anomali === 'anomali') {
            apiGetTingkatBidang(propBidang.id, sumberData)
              .then((d) => {
                if (map.hasLayer(popup)) popup.setContent(popupHtml(propBidang) + tingkatRingkasHtml(d))
              })
              .catch((err) => console.error('[Tingkat bidang] gagal memuat:', err))
          }
        } else {
          popup.setContent('<div style="font-size:12px;color:#64748B">Tidak ada bidang tanah di titik ini.</div>')
          onPersilTitik?.(null)
        }
      } catch (err) {
        // Tampilkan penyebab asli di console supaya mudah ditelusuri (CORS /
        // GeoServer mati / daftar kolom layer usang setelah migrasi).
        console.error('[Identify] GetFeatureInfo gagal:', err)
        if (map.hasLayer(popup)) {
          const pesan = String(err?.message ?? '')
          const usang = /Requested property:.*is not available/i.test(pesan)
          popup.setContent(
            '<div style="font-size:12px;color:#DC2626;max-width:260px">' +
            (usang
              ? 'Gagal memuat info: daftar kolom layer di GeoServer belum sinkron dengan tabel. Jalankan <code>php artisan geoserver:publish-layer --semua --sinkron</code>.'
              : 'Gagal memuat info dari GeoServer.') +
            `<div style="margin-top:4px;color:#64748B;word-break:break-word">Detail: ${esc(pesan.slice(0, 200))}</div>` +
            '</div>'
          )
        }
      } finally {
        setLoading(false)
      }
    },
    mousemove: (e) => {
      if (!enabled || !adaGeoserver || loading) return
      batalkanHoverPending()
      const token = ++hoverTokenRef.current
      hoverTimerRef.current = setTimeout(() => {
        const controller = new AbortController()
        hoverAbortRef.current = controller
        cariFitur(e.latlng, { signal: controller.signal })
          .then((feature) => {
            if (token !== hoverTokenRef.current) return // kursor sudah pindah, hasil ini basi
            setHovering(!!feature)
          })
          .catch(() => {
            if (token !== hoverTokenRef.current) return
            setHovering(false)
          })
      }, HOVER_DEBOUNCE_MS)
    },
    mouseout: () => {
      batalkanHoverPending()
      setHovering(false)
    },
  })

  useEffect(() => () => batalkanHoverPending(), [])

  useEffect(() => {
    const el = map.getContainer()
    el.style.cursor = !enabled || !adaGeoserver
      ? ''
      : loading ? 'progress' : (hovering ? 'pointer' : '')
    return () => { el.style.cursor = '' }
  }, [enabled, adaGeoserver, loading, hovering, map, sumberData])

  // Mode identifikasi dimatikan / GeoServer tidak dikonfigurasi -> pastikan
  // status hover tidak "nyangkut" aktif dari sebelumnya.
  useEffect(() => {
    if (!enabled || !adaGeoserver) { batalkanHoverPending(); setHovering(false) }
  }, [enabled, adaGeoserver])

  return null
}

/** Melaporkan level zoom peta ke komponen induk setiap kali berubah — dipakai
 *  untuk memutuskan kapan WMS boleh mulai dirender (lihat `wmsMinZoom` di
 *  bawah), terlepas dari showCoordinates/showMinimap aktif atau tidak. */
function ZoomReporter({ onZoomChange }) {
  const map = useMap()

  useMapEvents({
    zoomend: () => onZoomChange?.(map.getZoom()),
  })

  useEffect(() => { onZoomChange?.(map.getZoom()) }, [map, onZoomChange])

  return null
}

/**
 * Pin ringkasan per PROJECT (dataset) untuk tampilan default peta admin
 * sebelum WMS dimuat — satu lingkaran bernomor per project (jumlah bidang),
 * mirip pola cluster "Jumlah Kantor BPN" di peta publik. Diklik -> memanggil
 * `onPinClick(pin)` supaya halaman induk bisa flyTo + otomatis mem-filter ke
 * project tsb (yang sekaligus membuat WMS-nya dimuat, lihat Peta.jsx).
 */
function warnaPin(jumlah) {
  if (jumlah > 50) return '#1D4ED8' // biru tua, mirip kategori "> 50 Kantor"
  if (jumlah > 20) return '#2563EB'
  if (jumlah > 10) return '#3B82F6'
  return '#0F172A'
}

function ukuranPin(jumlah) {
  if (jumlah > 50) return 34
  if (jumlah > 20) return 30
  if (jumlah > 10) return 26
  return 20
}

function ProjectPinMarkers({ pins, onPinClick }) {
  if (!pins?.length) return null

  return pins.map((p) => {
    if (p.lat == null || p.lng == null || Number.isNaN(p.lat) || Number.isNaN(p.lng)) return null
    const size = ukuranPin(p.jumlah_fitur)
    const icon = L.divIcon({
      className: '',
      html: `<div style="
        width:${size}px;height:${size}px;border-radius:9999px;
        background:${warnaPin(p.jumlah_fitur)};color:#fff;
        display:flex;align-items:center;justify-content:center;
        font-size:${size > 28 ? 12 : 11}px;font-weight:700;
        border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.35);
        cursor:pointer;">${p.jumlah_fitur}</div>`,
      iconSize: [size, size],
      iconAnchor: [size / 2, size / 2],
    })

    return (
      <Marker
        key={p.dataset_id}
        position={[p.lat, p.lng]}
        icon={icon}
        eventHandlers={{ click: () => onPinClick?.(p) }}
      >
        <Popup>
          <div style={{ fontSize: 12, lineHeight: 1.5 }}>
            <b>{p.nama}</b>{p.wilayah ? ` — ${p.wilayah}` : ''}<br />
            {p.jumlah_fitur} bidang tanah{p.jumlah_anomali ? `, ${p.jumlah_anomali} anomali` : ''}<br />
            <span style={{ color: '#2563EB' }}>Klik pin untuk perbesar &amp; buka project ini</span>
          </div>
        </Popup>
      </Marker>
    )
  })
}

/** Switch geser (on/off) bergaya iOS — dipakai di panel "Layer Peta". */
function SwitchToggle({ checked, onChange, label }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onChange}
      className={`relative shrink-0 w-11 h-6 rounded-full transition-colors ${checked ? 'bg-blue-600' : 'bg-slate-300'}`}
    >
      <span
        className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${checked ? 'translate-x-5' : ''}`}
      />
    </button>
  )
}

/**
 * Tombol bulat "Layer" + panel "Layer Peta" berisi switch on/off per layer
 * (Bidang Tanah checker/validator & Titik Overlap/Gap). `items` =
 * [{ key, label, icon, checked, onToggle, swatch? }]. Kalau kosong, tidak dirender.
 */
function LayerPanel({ items }) {
  const [open, setOpen] = useState(false)
  if (!items.length) return null

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        title="Layer peta"
        aria-expanded={open}
        className={`absolute top-12 right-2 z-[1000] w-12 h-12 rounded-full shadow-card border flex flex-col items-center justify-center gap-0.5 text-[9px] font-semibold transition-colors ${
          open ? 'bg-blue-600 border-blue-600 text-white' : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
        }`}
      >
        <LayersIcon size={16} />
        Layer
      </button>

      {open && (
        <div className="absolute top-12 right-16 z-[1000] w-64 max-w-[calc(100%-5rem)] bg-white/95 backdrop-blur rounded-2xl shadow-lg border border-slate-200 p-4">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-semibold text-slate-800 text-sm">Layer Peta</h3>
            <button type="button" onClick={() => setOpen(false)} className="text-slate-400 hover:text-slate-600" title="Tutup">
              <XIcon size={16} />
            </button>
          </div>
          <ul className="space-y-1">
            {items.map((it) => (
              <li key={it.key} className="flex items-center gap-2.5 py-1.5">
                <span className="w-5 flex items-center justify-center text-slate-500">
                  {it.swatch
                    ? <span className="w-3 h-3 rounded-full border border-white shadow-sm" style={{ backgroundColor: it.swatch }} />
                    : it.icon}
                </span>
                <span className="flex-1 text-sm text-slate-700">{it.label}</span>
                <SwitchToggle checked={it.checked} onChange={it.onToggle} label={it.label} />
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  )
}

function CoordinateReadout({ coords }) {
  if (!coords) return null
  return (
    <div className="absolute top-2 right-2 z-[400] bg-white/90 border border-slate-200 rounded-md px-2 py-1 text-[10px] font-mono text-slate-500 pointer-events-none">
      {coords.lat.toFixed(5)}, {coords.lng.toFixed(5)}
    </div>
  )
}

function OverviewMinimap({ center, bounds, zoom }) {
  if (!center) return null
  const miniZoom = Math.max(zoom - 6, 4)

  return (
    <div className="absolute bottom-3 right-3 z-[400] w-32 h-24 sm:w-36 sm:h-28 rounded-lg overflow-hidden border-2 border-white shadow-card">
      <MapContainer
        center={center}
        zoom={miniZoom}
        style={{ height: '100%', width: '100%' }}
        zoomControl={false}
        dragging={false}
        scrollWheelZoom={false}
        doubleClickZoom={false}
        touchZoom={false}
        attributionControl={false}
      >
        <TileLayer url="/tiles/osm/{z}/{x}/{y}" />
        {bounds && <Rectangle bounds={bounds} pathOptions={{ color: '#DC2626', weight: 2, fillOpacity: 0.08 }} />}
      </MapContainer>
    </div>
  )
}

export default function MapView({
  // ---- Mode lama: seluruh data dikirim sebagai satu GeoJSON FeatureCollection
  // (dipakai halaman publik, pages/Peta.jsx) ----
  geojson,

  // ---- Mode baru: bidang tanah dirender GeoServer, browser hanya menampilkan
  // tile WMS + (opsional) satu fitur yang disorot lewat WFS/GetFeatureInfo
  // (dipakai halaman admin: pages/admin/Peta.jsx & pages/admin/ImporData.jsx) ----
  wmsConfig, // { url, layers, format, transparent, version, cql_filter? } — lihat api/geoserver.js#buildWmsLayerProps
  // Layer WMS KEDUA (data validator, tabel shp_features_validasi) — bentuk
  // props-nya SAMA PERSIS dengan wmsConfig di atas, dirender sebagai
  // <WMSTileLayer> terpisah (bukan digabung ke wmsConfig) supaya checker &
  // validator tetap dua layer independen di peta.
  wmsConfigValidasi,
  geoserverConfigForIdentify, // { base_url, workspace, layer_qualified } — dipakai utk WMS GetFeatureInfo saat peta diklik (layer checker)
  // Config identify untuk layer KEDUA (validator) — bentuknya SAMA PERSIS
  // dengan geoserverConfigForIdentify di atas. SEBELUMNYA tidak ada prop ini
  // sama sekali, jadi identifikasi klik/hover TIDAK PERNAH mengecek layer
  // validasi walau tile WMS-nya (wmsConfigValidasi) sudah tampil di peta —
  // klik pada bidang yang hanya ada di shp_features_validasi selalu
  // dilaporkan "tidak ada bidang tanah di titik ini" (lihat IdentifyOnClick).
  geoserverConfigForIdentifyValidasi,
  // 'cleansing' | 'sebelum' — sumber data layer bidang (Beranda). Diteruskan ke popup tingkat anomali
  // supaya bidang diklik dicari di tabel yang benar. Kosong = perilaku lama (halaman lain).
  sumberData,
  // Layer titik pendukung (shp_titik: titik overlap/gap) — props WMS (dari
  // buildWmsLayerProps) & config identify-nya. Dirender DI ATAS polygon.
  wmsConfigTitik,
  geoserverConfigForIdentifyTitik,
  // Toggle on/off layer titik — tombolnya dirender DI DALAM MapView (otomatis
  // ikut di semua halaman yang memberi wmsConfigTitik: Beranda, Peta, Impor
  // Data). Uncontrolled by default; halaman boleh mengontrolnya lewat
  // titikVisible + onTitikToggle (dipakai Peta supaya sinkron dgn checkbox).
  // `titikTunda`: layer sementara tidak digambar (mis. zoom masih terlalu
  // jauh) tapi tombol tetap tampil.
  titikVisible,
  onTitikToggle,
  titikTunda = false,
  // Layer vektor pendukung (shp_vektor: garis) — props WMS (dari
  // buildWmsLayerProps) & config identify-nya. Dirender DI ATAS polygon,
  // DI BAWAH titik. Toggle-nya sama polanya dengan titik (uncontrolled by default).
  wmsConfigVektor,
  geoserverConfigForIdentifyVektor,
  vektorVisible,
  onVektorToggle,
  vektorTunda = false,
  highlight, // GeoJSON Feature (geometry) satu bidang yang sedang disorot
  bbox, // { minx, miny, maxx, maxy } — cakupan data saat ini (dari PostGIS ST_Extent), dipakai fitBounds
  identifikasiOn = true, // aktif/nonaktifkan klik-untuk-identifikasi di peta
  onIdentify, // (featureGeoJSON) => void — dipanggil saat identifikasi di peta menemukan fitur

  // ---- Pin ringkasan per project (tampilan default sebelum WMS dimuat) ----
  projectPins, // [{ dataset_id, kode, nama, wilayah, lat, lng, jumlah_fitur, jumlah_anomali }]
  onPinClick, // (pin) => void — dipanggil saat sebuah pin project diklik
  onZoomChange, // (zoom:number) => void — dilaporkan tiap kali zoom peta berubah

  // ---- Basemap (citra dasar) ----
  // 'satelit' (default, Esri World Imagery) | 'jalan' (OpenStreetMap) |
  // 'topografi' (OpenTopoMap) | 'uav' (citra hasil UAV/drone milik sendiri).
  basemap = 'satelit',
  // Config WMS untuk basemap 'uav' — { url, layers, format, transparent,
  // version } (bentuknya SAMA PERSIS dengan wmsConfig, lihat
  // api/geoserver.js#buildWmsLayerProps), dikirim backend lewat GET
  // /peta/layers field `geoserver_uav` SETELAH datanya benar-benar
  // dipublish di GeoServer (lihat config/geoserver.php -> 'layer_uav').
  // Selama belum dikonfigurasi (null/undefined, kondisi saat ini), memilih
  // basemap 'uav' otomatis JATUH KEMBALI ke citra satelit + menampilkan
  // catatan kecil di pojok peta, supaya opsinya sudah bisa dipilih dari
  // sekarang tanpa membuat peta kosong begitu data UAV-nya siap dipasang.
  uavConfig,

  // ---- Dipakai kedua mode ----
  center = [-7.7326, 110.365],
  zoom = 13,
  // Level zoom MAKSIMUM peta (termasuk tombol zoom-in & scroll wheel).
  // Sebelumnya tidak diset sama sekali -> otomatis mentok di default
  // Leaflet (18, mengikuti batas asli tile Esri World Imagery). Dinaikkan
  // ke 24 di sini; tile yang sumbernya tidak punya resolusi native
  // sejauh itu (lihat maxNativeZoom per basemap di bawah) otomatis
  // di-"upscale" (diperbesar) oleh Leaflet begitu melewati batas aslinya,
  // bukan menampilkan peta kosong/error.
  maxZoom = 24,
  height = '100%',
  onFeatureClick, // mode lama: (properties) => void saat klik langsung fitur GeoJSON; mode baru: dipanggil juga hasil identify
  showScale = true,
  showCoordinates = false,
  showMinimap = false,
  fitToData = true, // otomatis fitBounds ke data (geojson/bbox) begitu dimuat, biar tak perlu geser/zoom manual
  focus, // { lat, lng, zoom? } — set ini (mis. dari klik baris tabel) supaya peta terbang ke lokasi tsb
}) {
  const geoJsonKey = useMemo(() => JSON.stringify(geojson?.features?.length || 0) + zoom, [geojson, zoom])
  // Bidang tanah yang terlibat di titik overlap/gap yang sedang diklik (FeatureCollection
  // dari GET /impor/titik/{id}/persil) — tampil sebagai outline, hilang saat klik di tempat lain.
  const [persilTitik, setPersilTitik] = useState(null)
  const persilTitikKey = useMemo(
    () => (persilTitik ? persilTitik.features.map((f) => f.id).join('|') : 'none'),
    [persilTitik]
  )
  const highlightKey = useMemo(
    () => (highlight ? JSON.stringify(highlight.properties?.id ?? highlight.id ?? highlight.geometry) : 'none'),
    [highlight]
  )
  // PENTING (anti-flicker): di-memo berdasar NILAI cql_filter, bukan dibuat
  // ulang tiap render — kalau tidak, MapView re-render (mis. tiap mousemove
  // saat showCoordinates aktif) akan selalu membuat objek params BARU, yang
  // membuat react-leaflet mengira parameter WMS berubah dan memanggil
  // layer.setParams() berulang-ulang -> tile WMS dimuat ulang terus (kelap-kelip),
  // padahal isinya sama persis dengan sebelumnya.
  //
  // *** BUG (filter tidak pernah "lepas" lagi setelah pernah aktif) ***
  // Leaflet (`L.TileLayer.WMS.setParams`) MENGGABUNG (`L.extend`) params baru
  // ke params lama, TIDAK menggantinya. Jadi begitu `cql_filter` pernah
  // terisi lalu kita kirim `undefined`/`{}` (mis. saat kategori anomali
  // dibalikin ke "Semua Kategori"), key `cql_filter` LAMA tetap nyangkut di
  // layer WMS-nya — peta terlihat masih tersaring padahal filter di UI
  // sudah "Semua". Solusi: SELALU kirim `cql_filter` eksplisit, pakai kata
  // kunci CQL `INCLUDE` (artinya "cocok dengan semua fitur") saat memang
  // tidak ada filter apa pun, supaya key-nya benar-benar ter-overwrite.
  const wmsParams = useMemo(
    () => ({
      cql_filter: wmsConfig?.cql_filter || 'INCLUDE',
      // Warna per jenis anomali (lihat App\Support\AnomaliSldBuilder di
      // backend) — disisipkan ke params WMS supaya benar-benar sampai ke
      // GeoServer sebagai parameter `sld_body`. Kalau tidak ada (mis.
      // wmsConfig lama sebelum fitur ini), key ini SENGAJA TIDAK
      // disertakan sama sekali (bukan string kosong) — beda dengan
      // cql_filter di atas yang punya nilai netral valid ('INCLUDE'),
      // sld_body tidak punya nilai "kosong tapi valid" seperti itu.
      ...(wmsConfig?.sld_body ? { sld_body: wmsConfig.sld_body } : {}),
    }),
    [wmsConfig?.cql_filter, wmsConfig?.sld_body]
  )
  // Sama seperti wmsParams di atas (anti-flicker: di-memo dari NILAI
  // cql_filter, bukan objek baru tiap render) — tapi untuk layer validasi,
  // yang punya instance WMSTileLayer & params-nya sendiri.
  const wmsParamsValidasi = useMemo(
    () => ({
      cql_filter: wmsConfigValidasi?.cql_filter || 'INCLUDE',
      ...(wmsConfigValidasi?.sld_body ? { sld_body: wmsConfigValidasi.sld_body } : {}),
    }),
    [wmsConfigValidasi?.cql_filter, wmsConfigValidasi?.sld_body]
  )
  // Sama seperti wmsParams/wmsParamsValidasi (anti-flicker), untuk layer titik.
  const wmsParamsTitik = useMemo(
    () => ({
      cql_filter: wmsConfigTitik?.cql_filter || 'INCLUDE',
      ...(wmsConfigTitik?.sld_body ? { sld_body: wmsConfigTitik.sld_body } : {}),
    }),
    [wmsConfigTitik?.cql_filter, wmsConfigTitik?.sld_body]
  )
  // Sama seperti wmsParamsTitik (anti-flicker), untuk layer vektor.
  const wmsParamsVektor = useMemo(
    () => ({
      cql_filter: wmsConfigVektor?.cql_filter || 'INCLUDE',
      ...(wmsConfigVektor?.sld_body ? { sld_body: wmsConfigVektor.sld_body } : {}),
    }),
    [wmsConfigVektor?.cql_filter, wmsConfigVektor?.sld_body]
  )
  // Switch on/off per layer (panel "Layer Peta"). Titik bisa dikontrol induk
  // (titikVisible/onTitikToggle); checker & validator selalu internal.
  // Default OFF: titik & vektor bisa jumlahnya banyak dan menambah beban render
  // WMS di peta, jadi baru dimuat/ditampilkan kalau pengguna menyalakannya sendiri
  // lewat panel "Layer Peta" (checkbox tetap tersedia, hanya kondisi awalnya mati).
  const [titikInternal, setTitikInternal] = useState(false)
  const [checkerOn, setCheckerOn] = useState(true)
  const [validasiOn, setValidasiOn] = useState(true)
  const titikOn = titikVisible ?? titikInternal
  const toggleTitik = onTitikToggle ?? (() => setTitikInternal((v) => !v))
  const titikTampil = Boolean(wmsConfigTitik) && titikOn && !titikTunda
  const [vektorInternal, setVektorInternal] = useState(false)
  const vektorOn = vektorVisible ?? vektorInternal
  const toggleVektor = onVektorToggle ?? (() => setVektorInternal((v) => !v))
  const vektorTampil = Boolean(wmsConfigVektor) && vektorOn && !vektorTunda
  const checkerTampil = Boolean(wmsConfig) && checkerOn
  const validasiTampil = Boolean(wmsConfigValidasi) && validasiOn

  const layerItems = [
    wmsConfig && { key: 'checker', label: wmsConfigValidasi ? 'Bidang Tanah (Checker)' : 'Bidang Tanah', icon: <Hexagon size={16} />, checked: checkerOn, onToggle: () => setCheckerOn((v) => !v) },
    wmsConfigValidasi && { key: 'validasi', label: 'Bidang Tanah (Validator)', icon: <Hexagon size={16} />, checked: validasiOn, onToggle: () => setValidasiOn((v) => !v) },
    wmsConfigVektor && { key: 'vektor', label: 'Vektor (Garis)', icon: <MinusIcon size={16} strokeWidth={3} style={{ color: '#7C3AED' }} />, checked: vektorOn, onToggle: toggleVektor },
    wmsConfigTitik && { key: 'titik', label: 'Titik Overlap / Gap', icon: <MapPin size={16} />, checked: titikOn, onToggle: toggleTitik },
  ].filter(Boolean)
  const [coords, setCoords] = useState(null)
  const [view, setView] = useState({ center: null, bounds: null, zoom })

  // basemap 'uav' tapi belum dikonfigurasi backend (uavConfig kosong) ->
  // jatuh kembali ke citra satelit supaya peta tidak pernah kosong, sambil
  // tetap menandai di UI bahwa pilihan ini belum benar-benar aktif.
  const uavBelumTersedia = basemap === 'uav' && !uavConfig
  const basemapAktif = uavBelumTersedia ? 'satelit' : basemap

  return (
    <div style={{ height }} className="relative rounded-xl overflow-hidden border border-slate-200">
      <MapContainer center={center} zoom={zoom} maxZoom={maxZoom} scrollWheelZoom style={{ height: '100%', width: '100%' }}>
        {/* Citra Satelit (Esri World Imagery) — meskipun secara GLOBAL Esri
            mengklaim resolusi tersedia sampai zoom 19, kenyataannya itu
            HANYA berlaku di kota-kota besar/negara maju; di banyak wilayah
            Indonesia (terutama luar Jawa) resolusi asli citranya cuma
            sampai zoom ~17. Kalau maxNativeZoom diset 19 padahal citra
            aslinya cuma sampai 17, Leaflet tetap MEMINTA tile z18-19 ke
            server, dan Esri BUKAN membalas 404 — dia balas gambar tile
            sungguhan yang isinya cuma tulisan "Map data not available at
            this zoom level". Tile itu lalu ikut tampil di peta, itulah
            sumber tulisan yang muncul. Makanya maxNativeZoom diturunkan ke
            17 (batas aman yang nyaris selalu tersedia di seluruh
            Indonesia): begitu user zoom in melewati 17, Leaflet BERHENTI
            minta tile baru dan otomatis memperbesar (upscale) tile
            terakhir sampai batas maxZoom (24), jadi tidak pernah lagi
            memuat tile placeholder "not available" itu.
            *** zIndex WAJIB diset EKSPLISIT di SEMUA basemap & layer WMS di
            bawah (bukan cuma di sini) ***: TileLayer & WMSTileLayer sama-sama
            memakai pane bawaan `tilePane` di Leaflet, jadi tanpa zIndex,
            urutan tampil atas/bawah cuma ikut urutan mount ke DOM. Basemap
            ini di-mount/unmount BERGANTIAN tiap kali pengguna ganti pilihan
            (satelit/jalan/topografi/uav) — begitu basemap baru mount SETELAH
            layer WMS data (wmsConfig/wmsConfigValidasi) sudah lebih dulu ada,
            basemap barunya bisa "menimpa" di atas layer data itu, sehingga
            data bidang tanah kelihatan hilang padahal cuma tertutup. zIndex
            rendah di sini (semua basemap) + zIndex lebih tinggi di WMS data
            (lihat di bawah) membuat urutannya SELALU pasti, apa pun urutan
            mount-nya. */}
        {basemapAktif === 'satelit' && (
          <TileLayer
            attribution='&copy; Esri &mdash; Source: Esri, Maxar, Earthstar Geographics'
            url="/tiles/esri/{z}/{x}/{y}"
            maxNativeZoom={17}
            maxZoom={maxZoom}
            zIndex={1}
            eventHandlers={{
              // Jaring pengaman tambahan: kalau suatu wilayah TERNYATA masih
              // mengembalikan tile "not available" walau sudah di bawah
              // maxNativeZoom (kasus langka), tile bermasalah itu langsung
              // disembunyikan (dibuat transparan) alih-alih dibiarkan
              // tampil dengan tulisannya.
              tileerror: (e) => {
                if (e?.tile) e.tile.style.visibility = 'hidden'
              },
            }}
          />
        )}

        {/* Peta Jalan (OpenStreetMap) — resolusi asli global OSM konsisten
            sampai zoom 19, jadi aman dipakai apa adanya. */}
        {basemapAktif === 'jalan' && (
          <TileLayer
            attribution='&copy; OpenStreetMap contributors'
            url="/tiles/osm/{z}/{x}/{y}"
            maxNativeZoom={19}
            maxZoom={maxZoom}
            zIndex={1}
          />
        )}

        {/* Topografi (OpenTopoMap) — resolusi asli lebih rendah (zoom 17) */}
        {basemapAktif === 'topografi' && (
          <TileLayer
            attribution='&copy; OpenTopoMap (CC-BY-SA)'
            url="/tiles/topo/{z}/{x}/{y}"
            maxNativeZoom={17}
            maxZoom={maxZoom}
            zIndex={1}
          />
        )}

        {/* Citra UAV/drone milik sendiri — dirender sebagai layer WMS dari
            GeoServer (config/geoserver.php -> 'layer_uav'), begitu backend
            mengirim uavConfig (field `geoserver_uav` di GET /peta/layers). */}
        {basemapAktif === 'uav' && uavConfig && (
          <WMSTileLayer
            key={`uav|${uavConfig.url}|${uavConfig.layers}`}
            url={uavConfig.url}
            layers={uavConfig.layers}
            format={uavConfig.format || 'image/png'}
            transparent={uavConfig.transparent ?? false}
            version={uavConfig.version || '1.1.0'}
            maxZoom={maxZoom}
            zIndex={1}
          />
        )}

        {showScale && <ScaleControl position="bottomleft" />}

        <ZoomReporter onZoomChange={onZoomChange} />

        {projectPins && <ProjectPinMarkers pins={projectPins} onPinClick={onPinClick} />}

        {/* Mode baru: raster WMS menampilkan seluruh bidang tanah (hasil filter/dataset).
            PENTING: `key` HANYA dari url+layers (identitas layer/koneksi GeoServer),
            BUKAN dari cql_filter. react-leaflet sudah bisa memperbarui `params`
            (termasuk cql_filter) pada instance WMSTileLayer yang sama lewat
            layer.setParams() — kalau cql_filter ikut masuk ke `key`, React akan
            unmount+remount SELURUH layer setiap filter berubah (mis. tiap kali
            checkbox anomali dicentang), yang artinya Leaflet melepas layer lama
            dari peta lalu memasang yang baru dari nol -> inilah yang terlihat
            sebagai peta "kelap-kelip"/flicker. Tanpa key dinamis ini, cuma
            tile-nya yang dimuat ulang dengan parameter baru, tanpa efek kedip. */}
        {checkerTampil && (
          <WMSTileLayer
            key={`${wmsConfig.url}|${wmsConfig.layers}`}
            url={wmsConfig.url}
            layers={wmsConfig.layers}
            format={wmsConfig.format || 'image/png'}
            transparent={wmsConfig.transparent ?? true}
            version={wmsConfig.version || '1.1.0'}
            params={wmsParams}
            // PENTING: WMSTileLayer default-nya berhenti render di zoom 18
            // (default bawaan Leaflet) — beda dengan basemap citra satelit,
            // GeoServer MENGGAMBAR ULANG raster ini sesuai zoom berapa pun
            // yang diminta (bukan tile statis beresolusi tetap), jadi cukup
            // disamakan dengan batas maksimum peta, TANPA perlu
            // maxNativeZoom (tidak ada "resolusi asli" yang membatasi WMS).
            maxZoom={maxZoom}
            // zIndex LEBIH TINGGI dari semua basemap (zIndex={1} di atas) —
            // supaya bidang tanah SELALU tampil di atas basemap apa pun yang
            // sedang dipilih, tidak peduli basemap-nya baru saja diganti
            // (di-mount) sebelum atau sesudah layer ini. Lihat catatan
            // lengkap di basemap TileLayer paling atas file ini.
            zIndex={10}
          />
        )}

        {/* Layer WMS KEDUA: data validator (shp_features_validasi) — sama
            polanya persis dengan layer checker di atas (key dari url+layers
            SAJA, bukan cql_filter, dengan alasan anti-flicker yang sama). */}
        {validasiTampil && (
          <WMSTileLayer
            key={`${wmsConfigValidasi.url}|${wmsConfigValidasi.layers}`}
            url={wmsConfigValidasi.url}
            layers={wmsConfigValidasi.layers}
            format={wmsConfigValidasi.format || 'image/png'}
            transparent={wmsConfigValidasi.transparent ?? true}
            version={wmsConfigValidasi.version || '1.1.0'}
            maxZoom={maxZoom}
            zIndex={10}
            params={wmsParamsValidasi}
          />
        )}

        {/* Layer WMS vektor pendukung (shp_vektor — garis). zIndex 15: di atas polygon
            (10) tapi di bawah titik (20), supaya titik overlap/gap tetap paling atas. */}
        {vektorTampil && (
          <WMSTileLayer
            key={`${wmsConfigVektor.url}|${wmsConfigVektor.layers}`}
            url={wmsConfigVektor.url}
            layers={wmsConfigVektor.layers}
            format={wmsConfigVektor.format || 'image/png'}
            transparent={wmsConfigVektor.transparent ?? true}
            version={wmsConfigVektor.version || '1.1.0'}
            maxZoom={maxZoom}
            zIndex={15}
            params={wmsParamsVektor}
          />
        )}

        {/* Layer WMS KETIGA: titik pendukung (shp_titik — titik overlap/gap).
            zIndex 20 (> polygon 10) supaya titik selalu tampil DI ATAS bidang. */}
        {titikTampil && (
          <WMSTileLayer
            key={`${wmsConfigTitik.url}|${wmsConfigTitik.layers}`}
            url={wmsConfigTitik.url}
            layers={wmsConfigTitik.layers}
            format={wmsConfigTitik.format || 'image/png'}
            transparent={wmsConfigTitik.transparent ?? true}
            version={wmsConfigTitik.version || '1.1.0'}
            maxZoom={maxZoom}
            zIndex={20}
            params={wmsParamsTitik}
          />
        )}

        {/* Mode baru: outline satu bidang yang sedang disorot (dari klik baris tabel / identifikasi) */}
        {highlight && (
          <GeoJSON key={highlightKey} data={highlight} style={styleHighlight} />
        )}
        {persilTitik && (
          <GeoJSON key={`persil-${persilTitikKey}`} data={persilTitik} style={styleHighlight} />
        )}

        {geojson && <FitToData geojson={geojson} enabled={fitToData} />}
        {bbox && <FitToBbox bbox={bbox} enabled={fitToData} />}
        {focus && <FlyToFocus focus={focus} />}

        {((checkerTampil && geoserverConfigForIdentify) || (validasiTampil && geoserverConfigForIdentifyValidasi) || (titikTampil && geoserverConfigForIdentifyTitik) || (vektorTampil && geoserverConfigForIdentifyVektor)) && (
          <IdentifyOnClick
            geoserverConfig={checkerTampil ? geoserverConfigForIdentify : null}
            cqlFilter={wmsConfig?.cql_filter}
            geoserverConfigValidasi={validasiTampil ? geoserverConfigForIdentifyValidasi : null}
            cqlFilterValidasi={wmsConfigValidasi?.cql_filter}
            geoserverConfigTitik={titikTampil ? geoserverConfigForIdentifyTitik : null}
            cqlFilterTitik={wmsConfigTitik?.cql_filter}
            geoserverConfigVektor={vektorTampil ? geoserverConfigForIdentifyVektor : null}
            cqlFilterVektor={wmsConfigVektor?.cql_filter}
            enabled={identifikasiOn}
            onIdentify={onIdentify}
            onFeatureClick={onFeatureClick}
            onPersilTitik={setPersilTitik}
            sumberData={sumberData}
          />
        )}

        {(showCoordinates || showMinimap) && (
          <MapTracker
            onMouseMove={showCoordinates ? setCoords : undefined}
            onViewChange={showMinimap ? (c, b, z) => setView({ center: c, bounds: b, zoom: z }) : undefined}
          />
        )}

        {/* Mode lama: seluruh data sebagai layer GeoJSON vector di browser */}
        {geojson && (
          <GeoJSON
            key={geoJsonKey}
            data={geojson}
            style={styleFeature}
            onEachFeature={(feature, layer) => {
              const p = feature.properties || {}
              const wilayah = p.desa_kelurahan || p.kelurahan || null
              layer.bindTooltip(
                `${p.nib || p.pemilik || 'Bidang tanah'}${wilayah ? ` &middot; ${wilayah}` : ''}`,
                { direction: 'top', opacity: 1, className: 'bpn-tooltip' }
              )
              layer.bindPopup(popupHtml(p))
              if (onFeatureClick) {
                layer.on('click', () => onFeatureClick(p))
              }
            }}
          />
        )}
      </MapContainer>

      {showCoordinates && <CoordinateReadout coords={coords} />}
      {showMinimap && <OverviewMinimap center={view.center} bounds={view.bounds} zoom={view.zoom} />}
      {/* Tombol "Layer" + panel switch on/off layer (Bidang Tanah & Titik) */}
      <LayerPanel items={layerItems} />

      {uavBelumTersedia && (
        <div className="absolute bottom-2 right-2 z-[1000] bg-amber-50 border border-amber-200 text-amber-800 text-[11px] px-2.5 py-1.5 rounded-lg shadow-sm max-w-[220px]">
          Citra UAV belum tersedia — menampilkan citra satelit sementara.
        </div>
      )}
    </div>
  )
}
import { useEffect, useMemo, useState, useCallback } from 'react'
import { MapContainer, TileLayer, WMSTileLayer, CircleMarker, ScaleControl } from 'react-leaflet'
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, Cell,
} from 'recharts'
import {
  Search, Filter, Download, Eye, History, X, FileDown,
  GitCompareArrows, ChevronLeft, ChevronRight, ChevronUp, ChevronDown, ChevronsUpDown, MapPin, PieChart,
  CheckCircle2, AlertTriangle, Info, FileText, Trash2, Loader2, User as UserIcon, Target,
} from 'lucide-react'
import {
  apiListValidatorDataset, apiBandingkanValidator, apiAnalitikValidator,
  apiRiwayatValidator, apiRiwayatValidatorShow, apiRiwayatValidatorDestroy,
} from '../../api/client.js'
import { buildWmsLayerProps } from '../../api/geoserver.js'
import { formatNumber, formatArea, formatPercent, formatDate } from '../../utils/format.js'
import AnomaliDonutChart from '../../components/AnomaliDonutChart.jsx'
import LaporanCetakValidator from './LaporanCetakValidator.jsx'
import IndikatorLangkah from '../../components/IndikatorLangkah.jsx'

const LANGKAH_AKURASI = ['Upload & Konfigurasi', 'Proses', 'Hasil']

const TAB_LIST = [
  { key: 'tumpang_tindih', label: 'Sama-sama Anomali', dot: 'bg-purple-500' },
  { key: 'unik_a', label: 'Hanya Terdeteksi Checker', dot: 'bg-blue-500' },
  { key: 'unik_b', label: 'Hanya Terdeteksi Validator', dot: 'bg-emerald-500' },
  // { key: 'terlewat_plugin', label: 'Terlewat oleh Checker', dot: 'bg-red-500' },
  { key: 'terlewat_plugin', label: 'Perbedaan Data', dot: 'bg-red-500' },
  { key: 'sehat_keduanya', label: 'Non-Anomali di Keduanya', dot: 'bg-slate-400' },
]

// 7 jenis anomali (satu sumber kebenaran dipakai dropdown filter & chart di
// drawer detail) — kode SENGAJA sama persis dengan ShpFeature::LABEL_JENIS_ANOMALI
// di backend, supaya array `jenis_anomali_a`/`jenis_anomali_b` pada tiap baris
// hasil /validator/bandingkan bisa langsung dicocokkan ke sini.
const JENIS_ANOMALI_META = [
  { kode: 'overlap_gap', label: 'Overlap-gap', warna: '#DC2626' },
  { kode: 'non_bidang', label: 'Non Bidang', warna: '#EA580C' },
  { kode: 'luar_adm', label: 'Di luar ADM', warna: '#D97706' },
  { kode: 'bidang_tdk_tepat', label: 'Bidang tidak tepat', warna: '#CA8A04' },
  { kode: 'luas_tdk_sesuai_su', label: 'Luas tidak sesuai SU', warna: '#65A30D' },
  { kode: 'bentuk_tdk_seragam', label: 'Bentuk bidang tidak seragam', warna: '#0D9488' },
  { kode: 'luas_tdk_wajar', label: 'Luas bidang tidak wajar', warna: '#7C3AED' },
]

const STATUS_BADGE = {
  tumpang_tindih: 'bg-purple-100 text-purple-700',
  unik_a: 'bg-blue-100 text-blue-700',
  unik_b: 'bg-emerald-100 text-emerald-700',
  terlewat_plugin: 'bg-red-100 text-red-700',
  sehat_keduanya: 'bg-slate-100 text-slate-600',
}

const STATUS_LABEL = {
  tumpang_tindih: 'Sama-sama Anomali',
  unik_a: 'Hanya Checker',
  unik_b: 'Hanya Visual',
  terlewat_plugin: 'Perbedaan Status',
  sehat_keduanya: 'Non-Anomali Keduanya',
}

const JAKARTA_CENTER = [-6.9, 107.55] // fallback: sekitar Bandung Raya

function downloadCsv(filename, rows) {
  if (!rows.length) return
  const header = Object.keys(rows[0])
  const body = rows.map((r) => header.map((h) => `"${String(r[h] ?? '').replace(/"/g, '""')}"`).join(','))
  const csv = [header.join(','), ...body].join('\r\n')
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

/**
 * Ambil SEMUA baris (lintas-halaman, tanpa filter search/jenis) untuk 4 tab
 * yang relevan dengan anomali (di luar 'sehat_keduanya', karena baris sehat
 * tidak punya jenis_anomali untuk direkap) — dipakai khusus saat menyusun
 * laporan cetak, supaya "Rekapitulasi Berdasarkan Jenis Anomali" & total
 * luas di laporan benar-benar mencakup seluruh data, bukan cuma satu
 * halaman/tab yang sedang aktif di tabel utama. Backend membatasi per_page
 * maksimal 2000 (lihat ValidatorController::bandingkan()), jadi di sini
 * di-loop per halaman sampai habis.
 */
async function ambilSemuaBarisUntukLaporan(kodeA, kodeB) {
  const statusRelevan = ['tumpang_tindih', 'unik_a', 'unik_b', 'terlewat_plugin']
  const semua = []
  for (const status of statusRelevan) {
    let halaman = 1
    let halamanTerakhir = 1
    do {
      const res = await apiBandingkanValidator(kodeA, kodeB, { status, page: halaman, perPage: 2000 })
      semua.push(...res.data)
      halamanTerakhir = res.meta.last_page
      halaman += 1
    } while (halaman <= halamanTerakhir)
  }
  return semua
}

/** Rekap per 7 jenis anomali (kode sama dengan JENIS_ANOMALI_META) dari kumpulan baris hasil ambilSemuaBarisUntukLaporan(). */
function hitungRekapJenisAnomali(semuaBaris) {
  const rekap = JENIS_ANOMALI_META.map((m) => ({
    kode: m.kode, label: m.label,
    totalPlugin: 0, totalManual: 0, samaSama: 0, hanyaPlugin: 0, hanyaManual: 0, perbedaanData: 0, selisihLuas: 0,
  }))
  const byKode = Object.fromEntries(rekap.map((r) => [r.kode, r]))

  semuaBaris.forEach((row) => {
    const jenisA = row.jenis_anomali_a || []
    const jenisB = row.jenis_anomali_b || []
    const semuaKode = Array.from(new Set([...jenisA, ...jenisB]))
    semuaKode.forEach((kode) => {
      const r = byKode[kode]
      if (!r) return
      if (jenisA.includes(kode)) r.totalPlugin += 1
      if (jenisB.includes(kode)) r.totalManual += 1
      if (row.status === 'tumpang_tindih') r.samaSama += 1
      else if (row.status === 'unik_a') r.hanyaPlugin += 1
      else if (row.status === 'unik_b') r.hanyaManual += 1
      else if (row.status === 'terlewat_plugin') r.perbedaanData += 1
      if (row.selisih_luas != null) r.selisihLuas += row.selisih_luas
    })
  })

  return rekap.filter((r) => r.totalPlugin || r.totalManual)
}

/** Total luas Checker/Validator/Selisih dari kumpulan baris anomali (dipakai bar chart di laporan cetak). */
function hitungTotalLuas(semuaBaris) {
  const checker = semuaBaris.reduce((s, r) => s + (r.luas_a || 0), 0)
  const validator = semuaBaris.reduce((s, r) => s + (r.luas_b || 0), 0)
  return { checker, validator, selisih: checker - validator }
}

/**
 * Susun tampilan "4. Hasil Analitik Validasi" (distribusi donut + insight
 * teks) dari confusion matrix yang SUDAH DIHITUNG oleh service Python
 * lewat GET /validator/analitik (lihat apiAnalitikValidator() &
 * ValidatorController::analitik() di backend) — angka TP/FP/FN/TN dan
 * metriknya (accuracy/precision/recall/F1/Kappa/MCC) TIDAK dihitung ulang
 * di sini, hanya diringkas untuk tampilan. Ini SENGAJA dipisah dari
 * perhitungan confusion matrix-nya sendiri, supaya kalau python_service
 * mati, tidak ada jalan pintas yang tetap menampilkan angka "seolah-olah"
 * benar — request ke /validator/analitik akan gagal duluan (lihat
 * useEffect di bawah) sebelum fungsi ini sempat dipanggil.
 *
 * `semuaBaris` (opsional) dipakai KHUSUS untuk satu insight soal perbedaan
 * luas terbesar (bukan bagian dari confusion matrix) — kalau gagal diambil,
 * insight itu saja yang dilewati.
 */
function bangunTampilanAnalitik(res, semuaBaris) {
  const perJenis = res.per_jenis || []

  // Distribusi jenis perbedaan (dipakai donut "Distribusi Jenis Perbedaan")
  // — jumlah kasus tidak sepakat (FP+FN) per jenis, 4 terbesar tampil sendiri,
  // sisanya digabung jadi "Lainnya".
  const perbedaanPerJenis = perJenis
    .map((r) => ({ ...r, selisih: r.fp + r.fn }))
    .filter((r) => r.selisih > 0)
    .sort((a, b) => b.selisih - a.selisih)
  const totalSelisih = perbedaanPerJenis.reduce((s, r) => s + r.selisih, 0)
  const utama = perbedaanPerJenis.slice(0, 4)
  const sisaJumlah = perbedaanPerJenis.slice(4).reduce((s, r) => s + r.selisih, 0)
  const distribusi = [
    ...utama.map((r) => ({
      kode: r.kode, nama: r.label, warna: r.warna, jumlah: r.selisih,
      persentase: totalSelisih ? (r.selisih / totalSelisih) * 100 : 0,
    })),
    ...(sisaJumlah > 0 ? [{
      kode: 'lainnya', nama: 'Lainnya', warna: '#94A3B8', jumlah: sisaJumlah,
      persentase: totalSelisih ? (sisaJumlah / totalSelisih) * 100 : 0,
    }] : []),
  ]

  // Insight utama — ringkas & dihitung dari angka confusion matrix hasil Python.
  const ringkasan = res.ringkasan || {}
  const insight = []
  const labelTingkat = ringkasan.persentase_kesesuaian >= 90 ? 'sangat tinggi'
    : ringkasan.persentase_kesesuaian >= 75 ? 'cukup tinggi' : 'perlu ditingkatkan'
  insight.push(`Tingkat kesesuaian data ${labelTingkat} (${formatPercent(ringkasan.persentase_kesesuaian)}).`)
  if (perbedaanPerJenis.length) {
    insight.push(`Sebagian besar perbedaan terjadi pada kategori "${perbedaanPerJenis[0].label}" (${formatNumber(perbedaanPerJenis[0].selisih)} kasus).`)
  }
  if (semuaBaris && semuaBaris.length) {
    const perbedaanLuasTerbesar = semuaBaris
      .filter((r) => r.perbedaan_persen != null)
      .sort((a, b) => b.perbedaan_persen - a.perbedaan_persen)[0]
    if (perbedaanLuasTerbesar) {
      const labelJenis = (perbedaanLuasTerbesar.jenis_anomali_label || [])[0] || 'kategori terkait'
      insight.push(`Perbedaan luas signifikan ditemukan pada ${formatPercent(perbedaanLuasTerbesar.perbedaan_persen)} data kategori "${labelJenis}".`)
    }
  }
  insight.push('Rekomendasi: lakukan peninjauan validator pada kategori dengan perbedaan tertinggi.')

  return {
    keseluruhan: res.keseluruhan,
    perJenis,
    distribusi,
    insight,
    dihitungPada: res.dihitung_pada ? new Date(res.dihitung_pada) : new Date(),
  }
}

function MiniPetaAnomali({ titik, sisi, judul, total, wmsProps, sumberLabel }) {
  // `titik` HANYA dipakai untuk menentukan titik pusat awal peta (fitView),
  // BUKAN untuk digambar sebagai marker satu-satu — polygon aslinya sudah
  // tampil lewat layer WMS di bawah. Menggambar ulang ribuan dot centroid DI
  // ATAS polygon yang sama menyebabkan tampilan bertumpuk (dot-dot saling
  // menutupi & menutupi polygon) tanpa menambah informasi baru, jadi
  // sengaja TIDAK dirender lagi di sini.
  const center = titik.length
    ? [titik[0].lat, titik[0].lng]
    : JAKARTA_CENTER

  // Peta ditampilkan begitu ada titik pusat UNTUK fitView, ATAU sudah ada
  // layer WMS-nya (dataset bisa saja punya polygon tanpa center_lat/lng
  // terisi) — supaya WMS shp_features (A) / shp_features_validasi (B) tetap
  // terlihat walau titik ringkasnya kosong.
  const tampilkanPeta = titik.length > 0 || Boolean(wmsProps)

  return (
    <div className="card overflow-hidden">
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-800">
          <span className={`w-2.5 h-2.5 rounded-full ${sisi === 'a' ? 'bg-blue-500' : 'bg-emerald-500'}`} />
          {judul}
        </div>
        <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${sisi === 'a' ? 'bg-blue-50 text-blue-700' : 'bg-emerald-50 text-emerald-700'}`}>
          {formatNumber(total)} bidang
        </span>
      </div>
      {sumberLabel && (
        <div className="px-4 pt-2 text-[11px] text-slate-400">
        
        </div>
      )}
      <div className="h-[280px]">
        {tampilkanPeta ? (
          <MapContainer center={center} zoom={14} scrollWheelZoom style={{ height: '100%', width: '100%' }}>
            <TileLayer
              attribution='&copy; OpenStreetMap contributors'
              url="/tiles/osm/{z}/{x}/{y}"
            />
            {/* Layer WMS sungguhan — Project Checker selalu shp_features, Project Validator
                selalu shp_features_validasi (lihat cql_dataset dari backend),
                supaya bidang tanah asli (poligon) terlihat apa adanya, tanpa
                ditimpa dot/marker tambahan. */}
            {wmsProps && <WMSTileLayer {...wmsProps} />}
            <ScaleControl position="bottomleft" />
          </MapContainer>
        ) : (
          <div className="h-full flex items-center justify-center text-sm text-slate-400">
            Tidak ada titik untuk ditampilkan
          </div>
        )}
      </div>
    </div>
  )
}

/** Chart 7 jenis anomali (bar horizontal, dua seri A vs B) untuk satu baris terpilih di drawer detail. */
function ChartJenisAnomaliBaris({ row }) {
  const data = useMemo(() => JENIS_ANOMALI_META.map((m) => ({
    ...m,
    a: (row.jenis_anomali_a || []).includes(m.kode) ? 1 : 0,
    b: (row.jenis_anomali_b || []).includes(m.kode) ? 1 : 0,
  })), [row])

  const adaData = data.some((d) => d.a || d.b)

  if (!adaData) {
    return (
      <div className="text-xs text-slate-400 border border-dashed border-slate-200 rounded-lg px-3 py-4 text-center">
        Tidak ada jenis anomali spesifik tercatat untuk baris ini.
      </div>
    )
  }

  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 4, right: 16, bottom: 4, left: 4 }} barCategoryGap="24%">
          <CartesianGrid horizontal={false} stroke="#F1F5F9" />
          <XAxis type="number" allowDecimals={false} domain={[0, 1]} hide />
          <YAxis
            type="category"
            dataKey="label"
            width={128}
            tick={{ fontSize: 10, fill: '#475569' }}
            tickLine={false}
            axisLine={false}
          />
          <Tooltip
            formatter={(value, name) => [value ? 'Terdeteksi' : 'Tidak ada', name === 'a' ? 'Project Checker' : 'Project Validator']}
            contentStyle={{ fontSize: 12, borderRadius: 8 }}
          />
          <Legend
            formatter={(value) => (value === 'a' ? 'Project Checker' : 'Project Validator')}
            wrapperStyle={{ fontSize: 11 }}
          />
          <Bar dataKey="a" name="a" fill="#2563EB" radius={[0, 4, 4, 0]} maxBarSize={10} />
          <Bar dataKey="b" name="b" fill="#10B981" radius={[0, 4, 4, 0]} maxBarSize={10} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}

/**
 * Peta lokasi SISI TUNGGAL (Project Checker saja, atau Project Validator saja) untuk satu
 * baris terpilih — sengaja dipisah jadi dua peta berdampingan (bukan satu
 * peta dengan dua layer WMS ditumpuk), supaya bidang A dan bidang B masing-
 * masing terlihat jelas tanpa saling menutupi ("numpuk"). WMS-nya disaring
 * ke ID bidang baris ini saja (bukan seluruh dataset), pakai `rawId`.
 */
function PetaLokasiSisi({ row, sisi, rawId, geoserver }) {
  const warna = sisi === 'a' ? '#2563EB' : '#10B981'
  const adaBidang = rawId != null && Boolean(geoserver)

  if (row.center_lat == null || row.center_lng == null) {
    return (
      <div className="h-64 flex items-center justify-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-lg">
        Koordinat tidak tersedia di Project {sisi.toUpperCase()}.
      </div>
    )
  }

  if (!adaBidang) {
    return (
      <div className="h-64 flex items-center justify-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-lg">
        Bidang ini tidak ada di Project {sisi.toUpperCase()}.
      </div>
    )
  }

  const center = [row.center_lat, row.center_lng]
  // PENTING: kolom `id` di shp_features/shp_features_validasi sekarang
  // bertipe VARCHAR (lihat migrasi ubah_id_shp_features_jadi_string), BUKAN
  // lagi bigint — jadi nilainya WAJIB dibungkus kutip tunggal di CQL,
  // kalau tidak GeoServer tidak akan mencocokkan feature yang dimaksud dan
  // layer WMS-nya tampil kosong / tidak sesuai baris yang dipilih.
  // Kutip tunggal di dalam id (kalau ada) di-escape jadi '' sesuai aturan CQL.
  const idAman = String(rawId).replace(/'/g, "''")
  const wms = buildWmsLayerProps(geoserver, { cqlFilter: `id = '${idAman}'` })

  return (
    <div className="rounded-lg overflow-hidden border border-slate-200">
      <div className={`flex items-center gap-2 px-3 py-2 text-xs font-semibold ${sisi === 'a' ? 'bg-blue-50 text-blue-700' : 'bg-emerald-50 text-emerald-700'}`}>
        <span className="w-2 h-2 rounded-full" style={{ backgroundColor: warna }} />
        Project {sisi.toUpperCase()} — {sisi === 'a' ? (row.id_anomali_a || '-') : (row.id_anomali_b || '-')}
      </div>
      <div className="h-64">
        <MapContainer center={center} zoom={18} scrollWheelZoom style={{ height: '100%', width: '100%' }}>
          <TileLayer
            attribution='&copy; OpenStreetMap contributors'
            url="/tiles/osm/{z}/{x}/{y}"
          />
          <WMSTileLayer {...wms} />
          <CircleMarker center={center} radius={8} weight={2} pathOptions={{ color: warna, fillColor: warna, fillOpacity: 0.3 }} />
          <ScaleControl position="bottomleft" />
        </MapContainer>
      </div>
    </div>
  )
}

/** Kartu ringkas satu sisi (A atau B) untuk perbandingan berdampingan di bawah peta. */
function KartuRingkasSisi({ row, sisi }) {
  const isA = sisi === 'a'

  const nib = row.nib
  const statusDb = isA ? row.status_anomali_a : row.status_anomali_b
  const luas = isA ? row.luas_a : row.luas_b
  const jenis = isA ? (row.jenis_anomali_a || []) : (row.jenis_anomali_b || [])
  const jenisLabel = jenis.map(
    (k) => JENIS_ANOMALI_META.find((m) => m.kode === k)?.label || k
  )

  return (
    <div
      className={`card p-3.5 space-y-2 border-t-2 ${
        isA ? 'border-t-blue-500' : 'border-t-emerald-500'
      }`}
    >
      <div
        className={`flex items-center gap-2 text-xs font-semibold ${
          isA ? 'text-blue-700' : 'text-emerald-700'
        }`}
      >
        <span
          className={`w-2 h-2 rounded-full ${
            isA ? 'bg-blue-500' : 'bg-emerald-500'
          }`}
        />
        Project {sisi.toUpperCase()}
      </div>

      <Row label="NIB" value={nib || '-'} />
      <Row
        label="Status (DB)"
        value={statusDb ? (statusDb === 'anomali' ? 'Anomali' : 'Non-Anomali') : '-'}
      />
      <Row label="Luas" value={luas != null ? formatArea(luas) : '-'} />
      <Row label="Jenis Anomali" value={jenisLabel.join(', ') || '-'} />
    </div>
  )
}

function DetailDrawer({ row, onClose, geoserverA, geoserverB }) {
  if (!row) return null
  return (
    <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/40 p-3 sm:p-6" onClick={onClose}>
      <div
        className="w-full max-w-6xl max-h-[92vh] bg-white rounded-2xl shadow-2xl overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header ringkas: identitas baris + tombol tutup */}
        <div className="sticky top-0 z-10 bg-white border-b border-slate-100 px-5 py-4 flex items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="font-bold text-slate-800">Detail Perbandingan Bidang</h3>
              <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${STATUS_BADGE[row.status]}`}>
                {STATUS_LABEL[row.status]}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              NIB: {row.nib || '-'} &middot; {row.lokasi}
            </p>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 shrink-0"><X size={20} /></button>
        </div>

        <div className="p-5 space-y-5">
          {/* 1. Peta lokasi bidang, dipisah per project (A & B) — hanya bidang
              baris ini yang tampil di masing-masing peta, bukan seluruh
              dataset, dan tidak ditumpuk dalam satu peta yang sama. */}
          <div>
            <h4 className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 uppercase tracking-wide mb-2">
              <MapPin size={13} /> Lokasi Bidang di Peta (Project Checker vs Project Validator)
            </h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <PetaLokasiSisi row={row} sisi="a" rawId={row.raw_id_a} geoserver={geoserverA} />
              <PetaLokasiSisi row={row} sisi="b" rawId={row.raw_id_b} geoserver={geoserverB} />
            </div>
          </div>

          {/* 2. Perbandingan ringkas A vs B: kartu berdampingan supaya mudah
              dibandingkan langsung, tanpa perlu scroll bolak-balik. */}
          <div>
            <h4 className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 uppercase tracking-wide mb-2">
              <GitCompareArrows size={13} /> Perbandingan Project Checker vs Project Validator
            </h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <KartuRingkasSisi row={row} sisi="a" />
              <KartuRingkasSisi row={row} sisi="b" />
            </div>

            {/* Metrik selisih yang memang perbandingan (bukan milik salah satu sisi) */}
            {/* <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-3"> */}
            <div className="mt-3 flex flex-wrap justify-center gap-3">
              <div className="card p-3 text-center w-full sm:w-56">
                <p className="text-[11px] text-slate-400">Selisih Luas</p>
                <p className="font-bold text-slate-800 text-sm">{row.selisih_luas != null ? formatArea(row.selisih_luas) : '-'}</p>
              </div>
              <div className="card p-3 text-center w-full sm:w-56">
                <p className="text-[11px] text-slate-400">Perbedaan (%)</p>
                <p className="font-bold text-amber-600 text-sm">{row.perbedaan_persen != null ? formatPercent(row.perbedaan_persen) : '-'}</p>
              </div>
              {/* <div className="card p-3 text-center">
                <p className="text-[11px] text-slate-400">Tingkat Keparahan</p>
                <p className="font-bold text-slate-800 text-sm capitalize">{row.tingkat_keparahan?.replace(/_/g, ' ') || '-'}</p>
              </div> */}
              <div className="card p-3 text-center w-full sm:w-56">
                <p className="text-[11px] text-slate-400">Cocok Jenis (Checker vs Validator)</p>
                <p className={`font-bold text-sm ${row.jenis_cocok == null ? 'text-slate-400' : row.jenis_cocok ? 'text-emerald-600' : 'text-amber-600'}`}>
                  {row.jenis_cocok == null ? '-' : row.jenis_cocok ? 'Sama' : 'Berbeda'}
                </p>
              </div>
            </div>
          </div>

          {/* 3. Rincian 7 jenis anomali, A vs B, dalam satu chart supaya
              perbedaannya langsung terlihat. */}
          <div>
            <h4 className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 uppercase tracking-wide mb-2">
              <PieChart size={13} /> Rincian 7 Jenis Anomali (Checker vs Validator)
            </h4>
            <ChartJenisAnomaliBaris row={row} />
          </div>
        </div>
      </div>
    </div>
  )
}

function Row({ label, value }) {
  return (
    <div className="flex items-start justify-between gap-3 py-1.5 border-b border-slate-50">
      <dt className="text-slate-500">{label}</dt>
      <dd className="font-medium text-slate-800 text-right">{value}</dd>
    </div>
  )
}

/** Judul kolom tabel yang bisa diklik untuk mengurutkan — panah menandakan kolom mana yang sedang aktif diurutkan & arahnya (naik/turun). */
function ThSort({ label, kolom, sortBy, sortDir, onSort, alignRight = false }) {
  const aktif = sortBy === kolom
  return (
    <th className={`px-3 py-2 font-medium ${alignRight ? 'text-right' : ''}`}>
      <button
        onClick={() => onSort(kolom)}
        className={`inline-flex items-center gap-1 hover:text-slate-800 ${aktif ? 'text-slate-800' : ''} ${alignRight ? 'flex-row-reverse' : ''}`}
      >
        {label}
        {aktif ? (
          sortDir === 'asc' ? <ChevronUp size={12} /> : <ChevronDown size={12} />
        ) : (
          <ChevronsUpDown size={12} className="text-slate-300" />
        )}
      </button>
    </th>
  )
}

/**
 * Modal "Riwayat Validasi" — daftar hasil validasi (menu Validator) yang
 * pernah dijalankan, direkap otomatis oleh backend tiap kali GET
 * /validator/analitik berhasil dihitung (lihat
 * ValidatorController::simpanRiwayat()). Daftarnya SUDAH diisolasi per
 * kantah oleh backend (batasiKeKantahSendiri()), jadi di sini tidak perlu
 * filter tambahan — role "kantah" otomatis hanya melihat riwayat miliknya
 * sendiri, admin melihat semua kantah.
 */
function RiwayatValidasiModal({
  open, onClose, data, loading, error, onGantiHalaman,
  detail, detailLoading, onLihatDetail, onTutupDetail,
  onHapus, hapusId, konfirmasiId,
}) {
  if (!open) return null

  const daftar = data?.data || []
  const meta = data?.meta || data // Laravel paginate() taruh current_page/last_page langsung di root

  return (
    <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/40 p-3 sm:p-6" onClick={onClose}>
      <div
        className="w-full max-w-3xl max-h-[88vh] bg-white rounded-2xl shadow-2xl overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 bg-white border-b border-slate-100 px-5 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <History size={16} className="text-slate-500" />
            <h3 className="font-bold text-slate-800">Riwayat Validasi</h3>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 shrink-0"><X size={20} /></button>
        </div>

        <div className="p-5">
          {detail ? (
            <RiwayatDetail
              riwayat={detail}
              loading={detailLoading}
              onKembali={onTutupDetail}
              onHapus={onHapus}
              hapusId={hapusId}
              konfirmasiId={konfirmasiId}
            />
          ) : (
            <>
              {loading && (
                <p className="text-sm text-slate-400 text-center py-10">Memuat riwayat...</p>
              )}
              {!loading && error && (
                <p className="text-sm text-red-500 text-center py-10">{error}</p>
              )}
              {!loading && !error && daftar.length === 0 && (
                <p className="text-sm text-slate-400 text-center py-10">
                  Belum ada riwayat validasi. Jalankan perbandingan Project A vs Project B untuk mulai merekam riwayat.
                </p>
              )}
              {!loading && !error && daftar.length > 0 && (
                <div className="space-y-2">
                  {daftar.map((r) => {
                    const sedangHapus = hapusId === r.id
                    const perluKonfirmasi = konfirmasiId === r.id
                    return (
                      <div
                        key={r.id}
                        className={`w-full text-left border rounded-xl px-4 py-3 transition-colors ${perluKonfirmasi ? 'border-red-300 bg-red-50' : 'border-slate-200 hover:bg-slate-50'}`}
                      >
                        <div className="flex items-start gap-2">
                          <button onClick={() => onLihatDetail(r.id)} className="flex-1 text-left min-w-0">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <p className="text-sm font-semibold text-slate-800">
                                {r.nama_a || r.kode_a} <span className="text-slate-400 font-normal">vs</span> {r.nama_b || r.kode_b}
                              </p>
                              <span className="text-[11px] text-slate-400">{formatDate(r.created_at)}</span>
                            </div>
                            <div className="flex flex-wrap items-center gap-3 mt-1.5">
                              <span className="text-[11px] text-slate-500">
                                Kesesuaian: <b className="text-slate-700">{r.persentase_kesesuaian != null ? formatPercent(r.persentase_kesesuaian, 1) : '-'}</b>
                              </span>
                              <span className="text-[11px] text-slate-500">
                                Overall Accuracy: <b className="text-emerald-600">{r.overall_accuracy != null ? formatPercent(r.overall_accuracy, 1) : '-'}</b>
                              </span>
                              {r.kantah && (
                                <span className="text-[11px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-500">{r.kantah.nama}</span>
                              )}
                            </div>
                          </button>
                          <button
                            type="button"
                            title={perluKonfirmasi ? 'Klik sekali lagi untuk menghapus' : 'Hapus riwayat ini'}
                            disabled={sedangHapus}
                            onClick={() => onHapus(r.id)}
                            className={`shrink-0 mt-0.5 w-7 h-7 flex items-center justify-center rounded-lg transition-colors disabled:opacity-50 ${perluKonfirmasi ? 'bg-red-600 text-white' : 'text-slate-400 hover:bg-red-50 hover:text-red-600'}`}
                          >
                            {sedangHapus ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
                          </button>
                        </div>
                        {perluKonfirmasi && !sedangHapus && (
                          <p className="text-[11px] text-red-600 mt-1.5">
                            Klik ikon tempat sampah sekali lagi untuk menghapus riwayat ini secara permanen.
                          </p>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}

              {/* Pagination sederhana — meta datang langsung dari Laravel paginate() */}
              {!loading && !error && meta?.last_page > 1 && (
                <div className="flex items-center justify-center gap-2 pt-4">
                  <button
                    disabled={meta.current_page <= 1}
                    onClick={() => onGantiHalaman(meta.current_page - 1)}
                    className="w-8 h-8 flex items-center justify-center rounded-lg border border-slate-300 text-slate-500 disabled:opacity-40"
                  >
                    <ChevronLeft size={14} />
                  </button>
                  <span className="text-xs text-slate-500 px-2">Hal. {meta.current_page} / {meta.last_page}</span>
                  <button
                    disabled={meta.current_page >= meta.last_page}
                    onClick={() => onGantiHalaman(meta.current_page + 1)}
                    className="w-8 h-8 flex items-center justify-center rounded-lg border border-slate-300 text-slate-500 disabled:opacity-40"
                  >
                    <ChevronRight size={14} />
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}

/** Detail satu baris riwayat — ringkasan pencocokan + confusion matrix keseluruhan yang tersimpan. */
function RiwayatDetail({ riwayat, loading, onKembali, onHapus, hapusId, konfirmasiId }) {
  if (loading || !riwayat) {
    return <p className="text-sm text-slate-400 text-center py-10">Memuat detail...</p>
  }

  const ringkasan = riwayat.ringkasan || {}
  const keseluruhan = riwayat.analitik?.keseluruhan || {}
  const perJenis = riwayat.analitik?.per_jenis || []
  const sedangHapus = hapusId === riwayat.id
  const perluKonfirmasi = konfirmasiId === riwayat.id

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <button onClick={onKembali} className="flex items-center gap-1 text-xs font-medium text-slate-400 hover:text-slate-600">
          <ChevronLeft size={12} /> Kembali ke daftar
        </button>
        {onHapus && (
          <button
            type="button"
            disabled={sedangHapus}
            onClick={() => onHapus(riwayat.id)}
            className={`flex items-center gap-1 text-xs font-medium px-2.5 py-1 rounded-lg transition-colors disabled:opacity-50 ${perluKonfirmasi ? 'bg-red-600 text-white' : 'text-red-500 hover:bg-red-50'}`}
          >
            {sedangHapus ? <Loader2 size={12} className="animate-spin" /> : <Trash2 size={12} />}
            {perluKonfirmasi ? 'Klik lagi untuk hapus' : 'Hapus Riwayat'}
          </button>
        )}
      </div>

      <div>
        <p className="text-sm font-semibold text-slate-800">
          {riwayat.nama_a || riwayat.kode_a} <span className="text-slate-400 font-normal">vs</span> {riwayat.nama_b || riwayat.kode_b}
        </p>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1 text-xs text-slate-400">
          <span>{formatDate(riwayat.created_at)}</span>
          {riwayat.kantah && <span>&middot; {riwayat.kantah.nama}</span>}
          {riwayat.user?.name && (
            <span className="inline-flex items-center gap-1"><UserIcon size={11} /> {riwayat.user.name}</span>
          )}
          {riwayat.ambang_geometri != null && (
            <span className="inline-flex items-center gap-1"><Target size={11} /> Ambang IoU {Number(riwayat.ambang_geometri).toFixed(2)}</span>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
        <KartuMetrik label="Sama-sama Anomali" value={formatNumber(ringkasan.tumpang_tindih)} tone="emerald" />
        <KartuMetrik label="Hanya Checker" value={formatNumber(ringkasan.unik_a)} tone="amber" />
        <KartuMetrik label="Hanya Validator" value={formatNumber(ringkasan.unik_b)} tone="blue" />
        <KartuMetrik label="Perbedaan Data" value={formatNumber(ringkasan.terlewat_plugin)} tone="red" />
        <KartuMetrik label="Sehat Keduanya" value={formatNumber(ringkasan.sehat_keduanya)} tone="slate" />
        <KartuMetrik label="Kesesuaian" value={ringkasan.persentase_kesesuaian != null ? formatPercent(ringkasan.persentase_kesesuaian, 1) : '-'} tone="emerald" />
      </div>

      {keseluruhan.akurasi != null && (
        <div className="pt-2 border-t border-slate-100">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <div className="text-center">
              <p className="text-[10px] text-slate-400">Accuracy</p>
              <p className="text-sm font-bold text-slate-800">{formatPercent(keseluruhan.akurasi * 100, 1)}</p>
            </div>
            <div className="text-center">
              <p className="text-[10px] text-slate-400">Precision</p>
              <p className="text-sm font-bold text-slate-800">{formatPercent(keseluruhan.presisi * 100, 1)}</p>
            </div>
            <div className="text-center">
              <p className="text-[10px] text-slate-400">Recall</p>
              <p className="text-sm font-bold text-slate-800">{formatPercent(keseluruhan.recall * 100, 1)}</p>
            </div>
            <div className="text-center">
              <p className="text-[10px] text-slate-400">F1</p>
              <p className="text-sm font-bold text-slate-800">{formatPercent(keseluruhan.f1 * 100, 1)}</p>
            </div>
          </div>
          <p className="text-[10px] text-slate-400 mt-2 leading-relaxed">
            Accuracy = (Sama-sama Anomali + Sehat Keduanya) &divide; seluruh bidang yang dibandingkan —
            jadi angka ini juga menghitung kesepakatan pada bidang SEHAT, bukan hanya bidang anomali.
          </p>
        </div>
      )}

      {perJenis.length > 0 && (
        <div className="pt-2 border-t border-slate-100">
          <p className="text-xs font-semibold text-slate-600 mb-2">Akurasi per Jenis Anomali</p>
          <div className="space-y-1.5">
            {perJenis.map((j) => (
              <div key={j.kode} className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-1.5 text-slate-600">
                  <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: j.warna }} />
                  {j.label || j.kode}
                </span>
                <b className="text-slate-800">{j.akurasi != null ? formatPercent(j.akurasi * 100, 1) : '-'}</b>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

/** Satu kartu metrik ringkas (TP/FP/FN/TN, atau Accuracy/Precision/Recall/F1) di section 4. */
function KartuMetrik({ label, value, sub, tone = 'slate' }) {
  const TONE = {
    emerald: 'bg-emerald-50 text-emerald-700',
    amber: 'bg-amber-50 text-amber-700',
    red: 'bg-red-50 text-red-700',
    blue: 'bg-blue-50 text-blue-700',
    slate: 'bg-slate-50 text-slate-700',
  }
  return (
    <div className={`rounded-xl p-3.5 ${TONE[tone] || TONE.slate}`}>
      <p className="text-[11px] font-medium uppercase tracking-wide opacity-70">{label}</p>
      <p className="text-2xl font-bold mt-0.5">{value}</p>
      {sub && <p className="text-[11px] opacity-70 mt-0.5">{sub}</p>}
    </div>
  )
}

/** Tabel ketepatan per jenis anomali (7 kategori): TP/FP/FN/TN + Precision/Recall/F1/Kappa — masing-masing baris merupakan satu confusion matrix independen per jenis anomali. */
function TabelPerJenisAnomali({ data }) {
  return (
    <div className="card overflow-hidden">
      <div className="px-4 py-3 border-b border-slate-100 font-semibold text-slate-800 text-sm">
        Ketepatan per Jenis Anomali ({data.length} Confusion Matrix Independen)
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-slate-500 border-b border-slate-100">
              <th className="px-3 py-2 font-medium">Jenis Anomali</th>
              <th className="px-3 py-2 font-medium text-right">TP</th>
              <th className="px-3 py-2 font-medium text-right">FP</th>
              <th className="px-3 py-2 font-medium text-right">FN</th>
              <th className="px-3 py-2 font-medium text-right">TN</th>
              <th className="px-3 py-2 font-medium text-right">Precision</th>
              <th className="px-3 py-2 font-medium text-right">Recall</th>
              <th className="px-3 py-2 font-medium text-right">F1-Score</th>
              <th className="px-3 py-2 font-medium text-right">Kappa</th>
            </tr>
          </thead>
          <tbody>
            {data.length === 0 && (
              <tr><td colSpan={9} className="text-center text-slate-400 py-6">Belum ada data jenis anomali untuk dianalisis.</td></tr>
            )}
            {data.map((r) => (
              <tr key={r.kode} className="border-b border-slate-50">
                <td className="px-3 py-2 text-slate-700 flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: r.warna }} />
                  {r.label}
                </td>
                <td className="px-3 py-2 text-right text-emerald-600 font-medium">{formatNumber(r.tp)}</td>
                <td className="px-3 py-2 text-right text-amber-600 font-medium">{formatNumber(r.fp)}</td>
                <td className="px-3 py-2 text-right text-red-600 font-medium">{formatNumber(r.fn)}</td>
                <td className="px-3 py-2 text-right text-slate-500">{formatNumber(r.tn)}</td>
                <td className="px-3 py-2 text-right text-slate-700">{formatPercent(r.presisi * 100, 1)}</td>
                <td className="px-3 py-2 text-right text-slate-700">{formatPercent(r.recall * 100, 1)}</td>
                <td className="px-3 py-2 text-right text-slate-700">{formatPercent(r.f1 * 100, 1)}</td>
                <td className="px-3 py-2 text-right text-slate-700">{r.kappa.toFixed(3).replace('.', ',')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

/** Section 4 lengkap: kartu TP/FP/FN/TN, kartu Accuracy/Precision/Recall/F1, Kappa & MCC, confusion matrix, tabel per jenis, insight, dan donut distribusi perbedaan. */
function HasilAnalitikValidasi({ analitik, loading, error, open, onToggle }) {
  return (
    <div className="card p-4 sm:p-5 space-y-4">
      <button onClick={onToggle} className="w-full flex flex-wrap items-center justify-between gap-2 text-left">
        <div>
          <h2 className="font-semibold text-slate-800 text-sm">2. Hasil Analitik Validasi</h2>
          <p className="text-xs text-slate-500 mt-0.5">Ringkasan statistik dan metrik validasi antara dua project.</p>
        </div>
        <div className="flex items-center gap-2 text-xs text-slate-400">
          {analitik && <span>Terakhir dihitung: {new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short' }).format(analitik.dihitungPada)}</span>}
          {open ? <ChevronUp size={16} className="text-slate-500" /> : <ChevronDown size={16} className="text-slate-500" />}
        </div>
      </button>

      {open && (
        loading ? (
          <p className="text-sm text-slate-400 py-6 text-center">Menghitung metrik analitik lewat layanan Python...</p>
        ) : error ? (
          <div className="flex flex-col items-center gap-2 py-6 text-center">
            <AlertTriangle size={20} className="text-red-500" />
            <p className="text-sm text-red-600 font-medium">{error}</p>
            <p className="text-xs text-slate-400">Confusion matrix di section ini dihitung oleh layanan Python (paradigma-api) — tidak ada perhitungan cadangan di browser.</p>
          </div>
        ) : !analitik ? (
          <p className="text-sm text-slate-400 py-6 text-center">Belum ada data untuk dianalisis.</p>
        ) : (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <KartuMetrik label="TP (Sama-sama)" value={formatNumber(analitik.keseluruhan.tp)} tone="emerald" />
              <KartuMetrik label="FP (Hanya Checker)" value={formatNumber(analitik.keseluruhan.fp)} tone="amber" />
              <KartuMetrik label="FN (Validator & Perbedaan Data)" value={formatNumber(analitik.keseluruhan.fn)} tone="red" />
              <KartuMetrik label="TN (Non-Anomali)" value={formatNumber(analitik.keseluruhan.tn)} tone="blue" />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1 text-center">
              <div>
                <p className="text-[11px] text-slate-400 uppercase tracking-wide">Accuracy</p>
                <p className="text-lg font-bold text-slate-800">{formatPercent(analitik.keseluruhan.akurasi * 100, 1)}</p>
              </div>
              <div>
                <p className="text-[11px] text-slate-400 uppercase tracking-wide">Precision</p>
                <p className="text-lg font-bold text-slate-800">{formatPercent(analitik.keseluruhan.presisi * 100, 1)}</p>
              </div>
              <div>
                <p className="text-[11px] text-slate-400 uppercase tracking-wide">Recall</p>
                <p className="text-lg font-bold text-slate-800">{formatPercent(analitik.keseluruhan.recall * 100, 1)}</p>
              </div>
              <div>
                <p className="text-[11px] text-slate-400 uppercase tracking-wide">F1-Score</p>
                <p className="text-lg font-bold text-slate-800">{formatPercent(analitik.keseluruhan.f1 * 100, 1)}</p>
              </div>
            </div>

            <div className="flex flex-wrap justify-center gap-8 pt-1 border-t border-slate-100 mt-1">
              <div className="text-center pt-3">
                <p className="text-[11px] text-slate-400 uppercase tracking-wide">Cohen's Kappa</p>
                <p className="text-base font-bold text-emerald-600">{formatPercent(analitik.keseluruhan.kappa * 100, 1)}</p>
              </div>
              <div className="text-center pt-3">
                <p className="text-[11px] text-slate-400 uppercase tracking-wide">MCC</p>
                <p className="text-base font-bold text-slate-800">{formatPercent(analitik.keseluruhan.mcc * 100, 1)}</p>
              </div>
            </div>

            <div className="pt-2">
              <TabelPerJenisAnomali data={analitik.perJenis} />
            </div>

            {/* Insight Utama & Distribusi Jenis Perbedaan — DINONAKTIFKAN sementara
                (bukan dihapus, khawatir dipakai lagi nanti). Untuk mengaktifkan
                kembali, hapus komentar di bawah ini. */}
            {/*
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-1">
              <div className="card p-4 space-y-2.5">
                <h3 className="flex items-center gap-1.5 font-semibold text-slate-800 text-sm">
                  <Info size={14} className="text-blue-500" /> Insight Utama
                </h3>
                <ul className="space-y-2">
                  {analitik.insight.map((teks, i) => (
                    <li key={i} className="flex items-start gap-2 text-sm text-slate-600">
                      {i === analitik.insight.length - 1
                        ? <AlertTriangle size={15} className="text-amber-500 shrink-0 mt-0.5" />
                        : <CheckCircle2 size={15} className="text-emerald-500 shrink-0 mt-0.5" />}
                      <span>{teks}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="card p-4 space-y-2">
                <h3 className="flex items-center gap-1.5 font-semibold text-slate-800 text-sm">
                  <PieChart size={14} className="text-purple-500" /> Distribusi Jenis Perbedaan
                </h3>
                {analitik.distribusi.length === 0 ? (
                  <p className="text-sm text-slate-400 py-6 text-center">Tidak ada perbedaan tercatat antara kedua project.</p>
                ) : (
                  <AnomaliDonutChart
                    data={analitik.distribusi}
                    total={analitik.distribusi.reduce((s, d) => s + d.jumlah, 0)}
                    labelTotal="Total Perbedaan"
                  />
                )}
              </div>
            </div>
            */}
          </>
        )
      )}
    </div>
  )
}

export default function AkurasiData() {
  const [datasets, setDatasets] = useState([])
  const [kodeA, setKodeA] = useState('')
  const [kodeB, setKodeB] = useState('')
  const [loadingDatasets, setLoadingDatasets] = useState(true)

  const [hasil, setHasil] = useState(null)
  const [loadingBanding, setLoadingBanding] = useState(false)
  const [errorBanding, setErrorBanding] = useState('')

  const [tab, setTab] = useState('tumpang_tindih')
  const [search, setSearch] = useState('')
  const [searchDebounced, setSearchDebounced] = useState('')
  const [page, setPage] = useState(1)
  const [perPage] = useState(10)
  const [showFilter, setShowFilter] = useState(false)
  const [jenisFilter, setJenisFilter] = useState('')
  const [sortBy, setSortBy] = useState('')
  const [sortDir, setSortDir] = useState('asc')
  const [selectedRow, setSelectedRow] = useState(null)

  // Data khusus laporan cetak (PDF) — rekap per jenis anomali & total luas,
  // dihitung dari SELURUH baris (bukan cuma tab/halaman yang sedang aktif).
  // Disimpan terpisah dari `hasil` supaya tidak memicu render ulang tabel
  // detail tiap kali berubah.
  const [rekapJenisLaporan, setRekapJenisLaporan] = useState([])
  const [totalLuasLaporan, setTotalLuasLaporan] = useState({ checker: 0, validator: 0, selisih: 0 })
  const [cetakLoading, setCetakLoading] = useState(false)
  const [nomorLaporan] = useState(
    () => `VAL-${new Date().toISOString().slice(0, 10)}-${String(Math.floor(Math.random() * 9000) + 1000)}`
  )

  // "4. Hasil Analitik Validasi" — confusion matrix, precision/recall/F1,
  // Kappa/MCC, ketepatan per jenis anomali, insight, & distribusi
  // perbedaan. Angka confusion matrix-nya SENGAJA diambil dari
  // GET /validator/analitik (dihitung oleh service Python, lihat
  // apiAnalitikValidator() & ValidatorController::analitik()) — TIDAK ADA
  // perhitungan cadangan di browser, jadi kalau python_service mati,
  // section ini akan menampilkan error (lihat analitikError), bukan diam-
  // diam tetap menampilkan angka.
  const [analitik, setAnalitik] = useState(null)
  const [analitikLoading, setAnalitikLoading] = useState(false)
  const [analitikError, setAnalitikError] = useState('')
  const [analitikOpen, setAnalitikOpen] = useState(true)

  // "Riwayat Validasi" — daftar hasil validasi (menu ini) yang sudah pernah
  // dijalankan & direkap otomatis ke database tiap kali GET
  // /validator/analitik berhasil (lihat ValidatorController::simpanRiwayat()).
  // Modalnya hanya di-fetch saat pertama kali dibuka (bukan tiap render),
  // supaya tidak memicu request berulang tiap tombol footer terlihat.
  const [riwayatOpen, setRiwayatOpen] = useState(false)
  const [riwayatData, setRiwayatData] = useState(null)
  const [riwayatLoading, setRiwayatLoading] = useState(false)
  const [riwayatError, setRiwayatError] = useState('')
  const [riwayatPage, setRiwayatPage] = useState(1)
  const [riwayatDetail, setRiwayatDetail] = useState(null)
  const [riwayatDetailLoading, setRiwayatDetailLoading] = useState(false)
  // Id riwayat yang sedang diproses hapus (dipakai untuk nonaktifkan tombol
  // & tampilkan spinner kecil HANYA pada baris/detail yang bersangkutan,
  // bukan mengunci seluruh modal) + id yang sedang dikonfirmasi (klik
  // pertama = tanya konfirmasi, klik kedua pada tombol yang sama = eksekusi).
  const [riwayatHapusId, setRiwayatHapusId] = useState(null)
  const [riwayatKonfirmasiId, setRiwayatKonfirmasiId] = useState(null)

  const muatRiwayat = useCallback((halaman = 1) => {
    setRiwayatLoading(true)
    setRiwayatError('')
    apiRiwayatValidator({ page: halaman, perPage: 10 })
      .then((res) => {
        setRiwayatData(res)
        setRiwayatPage(halaman)
      })
      .catch((err) => setRiwayatError(err?.response?.data?.message || 'Gagal memuat riwayat validasi.'))
      .finally(() => setRiwayatLoading(false))
  }, [])

  const bukaRiwayat = useCallback(() => {
    setRiwayatOpen(true)
    setRiwayatDetail(null)
    muatRiwayat(1)
  }, [muatRiwayat])

  const lihatDetailRiwayat = useCallback((id) => {
    setRiwayatDetailLoading(true)
    apiRiwayatValidatorShow(id)
      .then((res) => setRiwayatDetail(res))
      .catch(() => setRiwayatError('Gagal memuat detail riwayat.'))
      .finally(() => setRiwayatDetailLoading(false))
  }, [])

  // Hapus satu baris riwayat. Klik pertama pada tombol hapus HANYA
  // menyalakan mode konfirmasi (riwayatKonfirmasiId) supaya tidak ada baris
  // yang kehapus tidak sengaja gara-gara salah klik; klik kedua pada tombol
  // yang SAMA baru benar-benar memanggil API. Setelah berhasil, baris
  // dibuang dari daftar yang sedang tampil secara optimis (tanpa fetch
  // ulang) — kalau kebetulan sedang membuka detail baris yang sama, detail
  // ditutup dan kembali ke daftar.
  const hapusRiwayat = useCallback((id) => {
    if (riwayatKonfirmasiId !== id) {
      setRiwayatKonfirmasiId(id)
      return
    }

    setRiwayatHapusId(id)
    apiRiwayatValidatorDestroy(id)
      .then(() => {
        setRiwayatData((prev) => {
          if (!prev) return prev
          const daftarBaru = (prev.data || []).filter((r) => r.id !== id)
          const totalBaru = typeof prev.total === 'number' ? Math.max(0, prev.total - 1) : prev.total
          return { ...prev, data: daftarBaru, total: totalBaru }
        })
        setRiwayatDetail((prev) => (prev?.id === id ? null : prev))
      })
      .catch((err) => setRiwayatError(err?.response?.data?.message || 'Gagal menghapus riwayat validasi.'))
      .finally(() => {
        setRiwayatHapusId(null)
        setRiwayatKonfirmasiId(null)
      })
  }, [riwayatKonfirmasiId])

  useEffect(() => {
    apiListValidatorDataset()
      .then((data) => {
        setDatasets(data)
        const untukA = data.filter((d) => d.bisa_a)
        const untukB = data.filter((d) => d.bisa_b)
        if (untukA.length) setKodeA(untukA[0].kode)
        if (untukB.length) setKodeB(untukB.find((d) => d.kode !== untukA[0]?.kode)?.kode || untukB[0].kode)
      })
      .catch(() => setDatasets([]))
      .finally(() => setLoadingDatasets(false))
  }, [])

  useEffect(() => {
    const t = setTimeout(() => setSearchDebounced(search), 350)
    return () => clearTimeout(t)
  }, [search])

  // Muat ulang analitik (section 4) setiap kali PASANGAN project berganti
  // (bukan tiap kali tab/filter tabel detail berubah) — sengaja diberi key
  // primitif (kode project, bukan objek `hasil` utuh) supaya polling tabel
  // detail di useEffect lain (yang juga men-setHasil) tidak memicu fetch
  // ulang seluruh baris di sini.
  const kodeProjectA = hasil?.project_a?.kode
  const kodeProjectB = hasil?.project_b?.kode
  useEffect(() => {
    if (!kodeProjectA || !kodeProjectB) {
      setAnalitik(null)
      setAnalitikError('')
      return
    }
    let batal = false
    setAnalitikLoading(true)
    setAnalitikError('')
    // Confusion matrix keseluruhan & per-jenis WAJIB dari service Python
    // (apiAnalitikValidator) — kalau itu gagal, section 4 langsung
    // menampilkan error, tidak menunggu/menggabung apa pun. `semuaBaris`
    // hanya dipakai untuk satu insight soal perbedaan luas (bukan bagian
    // dari confusion matrix), jadi boleh gagal diam-diam (fallback null).
    Promise.all([
      apiAnalitikValidator(kodeProjectA, kodeProjectB),
      ambilSemuaBarisUntukLaporan(kodeProjectA, kodeProjectB).catch(() => null),
    ])
      .then(([res, semuaBaris]) => {
        if (batal) return
        setAnalitik(bangunTampilanAnalitik(res, semuaBaris))
      })
      .catch((err) => {
        if (batal) return
        setAnalitik(null)
        setAnalitikError(
          err?.response?.data?.message
          || 'Layanan analitik Python (confusion matrix) tidak tersedia. Pastikan paradigma-api (FastAPI) sedang berjalan.'
        )
      })
      .finally(() => { if (!batal) setAnalitikLoading(false) })
    return () => { batal = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kodeProjectA, kodeProjectB])

  const jalankanPerbandingan = useCallback((kA, kB) => {
    if (!kA || !kB) return
    setLoadingBanding(true)
    setErrorBanding('')
    apiBandingkanValidator(kA, kB, { status: 'tumpang_tindih', page: 1, perPage })
      .then((res) => {
        setHasil(res)
        setTab('tumpang_tindih')
        setPage(1)
      })
      .catch((err) => setErrorBanding(err?.response?.data?.message || 'Gagal membandingkan project.'))
      .finally(() => setLoadingBanding(false))
  }, [perPage])

  // Muat ulang tabel detail saat tab/pencarian/filter/urutan/halaman berubah (tanpa mengulang seluruh perbandingan/peta).
  useEffect(() => {
    if (!hasil) return
    apiBandingkanValidator(hasil.project_a.kode, hasil.project_b.kode, {
      status: tab, search: searchDebounced, jenisAnomali: jenisFilter, sort: sortBy, dir: sortDir, page, perPage,
    }).then((res) => {
      setHasil((prev) => ({ ...prev, data: res.data, meta: res.meta }))
    }).catch(() => {})
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, searchDebounced, jenisFilter, sortBy, sortDir, page])

  // Klik judul kolom yang bisa diurutkan: klik pertama urutkan naik (asc),
  // klik lagi di kolom yang sama membalik ke turun (desc), klik kolom lain
  // mulai lagi dari asc — pola umum tabel yang bisa diurutkan.
  const toggleSort = (kolom) => {
    setSortDir(sortBy === kolom && sortDir === 'asc' ? 'desc' : 'asc')
    setSortBy(kolom)
    setPage(1)
  }

  // Project Checker HANYA dari dataset yang benar-benar punya baris di shp_features
  // (checker), Project Validator HANYA dari dataset yang punya baris di
  // shp_features_validasi (validator) — lihat backend index()/bandingkan().
  // Dua pool ini SENGAJA terpisah (bukan cuma dua dropdown yang sama),
  // supaya tidak mungkin salah pilih dataset yang tabelnya kosong.
  const datasetsA = useMemo(() => datasets.filter((d) => d.bisa_a), [datasets])
  const datasetsB = useMemo(() => datasets.filter((d) => d.bisa_b), [datasets])

  const jenisAnomaliOptions = useMemo(
    () => JENIS_ANOMALI_META.map((m) => [m.kode, m.label]),
    [],
  )

  // Props <WMSTileLayer> untuk peta Project Checker (selalu layer shp_features) &
  // Project Validator (selalu layer shp_features_validasi) — disaring ke dataset yang
  // sedang dipilih lewat `cql_dataset` yang sudah dirakit backend
  // (ValidatorController::bandingkan()), supaya WMS yang tampil di tiap sisi
  // TIDAK PERNAH tertukar/tumpang tindih dengan project lain.
  const wmsPropsA = useMemo(
    () => (hasil ? buildWmsLayerProps(hasil.geoserver, { cqlFilter: hasil.geoserver?.cql_dataset }) : null),
    [hasil],
  )
  const wmsPropsB = useMemo(
    () => (hasil ? buildWmsLayerProps(hasil.geoserver_validasi, { cqlFilter: hasil.geoserver_validasi?.cql_dataset }) : null),
    [hasil],
  )

  const eksporCsv = async () => {
    if (!hasil) return
    const res = await apiBandingkanValidator(hasil.project_a.kode, hasil.project_b.kode, {
      status: tab, search: searchDebounced, jenisAnomali: jenisFilter, sort: sortBy, dir: sortDir, page: 1, perPage: 2000,
    })
    const rows = res.data.map((r) => ({
      Status: STATUS_LABEL[r.status],
      'ID Anomali Checker': r.id_anomali_a || '',
      'ID Anomali Validator': r.id_anomali_b || '',
      NIB: r.nib || '',
      Lokasi: r.lokasi,
      'Luas A (m2)': r.luas_a ?? '',
      'Luas B (m2)': r.luas_b ?? '',
      'Selisih Luas (m2)': r.selisih_luas ?? '',
      'Perbedaan (%)': r.perbedaan_persen ?? '',
      'Jenis Anomali': (r.jenis_anomali_label || []).join('; '),
    }))
    downloadCsv(`validator_${hasil.project_a.kode}_vs_${hasil.project_b.kode}_${tab}.csv`, rows)
  }

  /**
   * Ekspor PDF: ambil seluruh baris anomali (semua tab, tanpa filter/paginasi)
   * untuk menyusun rekap per jenis anomali & total luas di laporan cetak,
   * lalu panggil window.print(). Laporan (LaporanCetakValidator) sudah
   * dirender terus-menerus di luar layar begitu `hasil` ada, jadi peta di
   * dalamnya sudah siap tanpa perlu delay tambahan.
   */
  const eksporPdf = async () => {
    if (!hasil) return
    setCetakLoading(true)
    try {
      const semuaBaris = await ambilSemuaBarisUntukLaporan(hasil.project_a.kode, hasil.project_b.kode)
      setRekapJenisLaporan(hitungRekapJenisAnomali(semuaBaris))
      setTotalLuasLaporan(hitungTotalLuas(semuaBaris))
      // Beri jeda satu tick render supaya LaporanCetakValidator sempat
      // menerima props terbaru sebelum dialog print browser dibuka.
      setTimeout(() => window.print(), 150)
    } catch (err) {
      setErrorBanding('Gagal menyiapkan laporan PDF. Coba lagi.')
    } finally {
      setCetakLoading(false)
    }
  }

  const meta = hasil?.meta || { current_page: 1, last_page: 1, total: 0 }

  return (
    <main className="flex-1 p-4 sm:p-6 space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-blue-600 uppercase tracking-wide">Akurasi Data</p>
          <h1 className="font-bold text-slate-800 text-2xl mt-0.5">Pengecekan Akurasi Data</h1>
          <p className="text-sm text-slate-500 mt-0.5">Cocokkan dan validasi anomali bidang tanah antara dua project untuk memastikan kesesuaian data.</p>
        </div>
        <button
          onClick={bukaRiwayat}
          className="flex items-center gap-2 text-sm font-medium border border-slate-300 rounded-lg px-3.5 py-2 text-slate-600 hover:bg-slate-50"
        >
          <History size={15} /> Riwayat Validasi
        </button>
      </div>

      <IndikatorLangkah langkahAktif={loadingBanding ? 2 : hasil ? 3 : 1} daftar={LANGKAH_AKURASI} />

      {/* 1. Pilih project */}
      <div className="card p-4 sm:p-5 space-y-4">
        <h2 className="font-semibold text-slate-800 text-sm">1. Pilih Project untuk Dibandingkan</h2>


        <div className="grid grid-cols-1 lg:grid-cols-[1fr_1fr_auto] gap-4">
          {/* Project Checker */}
          <div className="flex flex-col">
            <label className="flex items-center gap-1.5 text-xs font-medium text-slate-600 mb-1">
              <span className="w-2 h-2 rounded-full bg-blue-500" />
              Project Checker
            </label>

            <select
              value={kodeA}
              onChange={(e) => setKodeA(e.target.value)}
              className="w-full h-11 text-sm border border-slate-300 rounded-lg px-3 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
            >
              <option value="">
                {loadingDatasets ? "Memuat project..." : "Pilih project"}
              </option>

              {datasetsA.map((d) => (
                <option key={d.kode} value={d.kode}>
                  {d.nama} ({d.kode})
                </option>
              ))}
            </select>

            <div className="h-5 mt-1">
              {kodeA ? (
                <p className="text-[11px] text-slate-400">
                  Wilayah: {datasets.find((d) => d.kode === kodeA)?.wilayah || "-"} ·{" "}
                  {formatNumber(
                    datasets.find((d) => d.kode === kodeA)?.total_checker || 0
                  )} bidang (checker)
                </p>
              ) : (
                !loadingDatasets &&
                datasetsA.length === 0 && (
                  <p className="text-[11px] text-amber-600">
                    Belum ada project Checker.
                  </p>
                )
              )}
            </div>
          </div>

          {/* Project Validator */}
          <div className="flex flex-col">
            <label className="flex items-center gap-1.5 text-xs font-medium text-slate-600 mb-1">
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
              Project Validator
            </label>

            <select
              value={kodeB}
              onChange={(e) => setKodeB(e.target.value)}
              className="w-full h-11 text-sm border border-slate-300 rounded-lg px-3 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
            >
              <option value="">
                {loadingDatasets ? "Memuat project..." : "Pilih project"}
              </option>

              {datasetsB.map((d) => (
                <option key={d.kode} value={d.kode}>
                  {d.nama} ({d.kode})
                </option>
              ))}
            </select>

            <div className="h-5 mt-1">
              {kodeB ? (
                <p className="text-[11px] text-slate-400">
                  Wilayah: {datasets.find((d) => d.kode === kodeB)?.wilayah || "-"} ·{" "}
                  {formatNumber(
                    datasets.find((d) => d.kode === kodeB)?.total_validator || 0
                  )} bidang (validator)
                </p>
              ) : (
                !loadingDatasets &&
                datasetsB.length === 0 && (
                  <p className="text-[11px] text-amber-600">
                    Belum ada project Validator.
                  </p>
                )
              )}
            </div>
          </div>

          {/* Tombol */}
          <div className="flex items-start pt-[20px]">
            <button
              onClick={() => jalankanPerbandingan(kodeA, kodeB)}
              disabled={!kodeA || !kodeB || kodeA === kodeB || loadingBanding}
              className="h-11 px-6 flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-lg disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Search size={15} />
              {loadingBanding ? "Membandingkan..." : "Bandingkan Sekarang"}
            </button>
          </div>
        </div>

        {kodeA && kodeB && kodeA === kodeB && (
          <div className="flex items-center gap-2 bg-amber-50 border border-amber-200 text-amber-700 text-sm rounded-lg px-4 py-2.5">
            Pilih dua project yang berbeda untuk dibandingkan.
          </div>
        )}

        {hasil && (
          <div className={`flex items-center gap-2 text-sm rounded-lg px-4 py-2.5 border ${
            hasil.wilayah_sama ? 'bg-emerald-50 border-emerald-200 text-emerald-700' : 'bg-amber-50 border-amber-200 text-amber-700'
          }`}>
            {hasil.wilayah_sama ? (
              <>Wilayah sama: {hasil.project_a.wilayah} &ndash; Data akan dibandingkan berdasarkan lokasi yang sama.</>
            ) : (
              <>Wilayah berbeda ({hasil.project_a.wilayah || '-'} vs {hasil.project_b.wilayah || '-'}) &ndash; hasil pencocokan tetap ditampilkan berdasarkan NIB.</>
            )}
          </div>
        )}

        {errorBanding && (
          <div className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-4 py-2.5">{errorBanding}</div>
        )}
      </div>

      {!hasil && !errorBanding && (
        <div className="card p-10 flex flex-col items-center justify-center text-center text-slate-400 gap-2">
          <GitCompareArrows size={32} />
          <p className="text-sm">Pilih Project Checker & Project Validator, lalu klik <b>Bandingkan Sekarang</b> untuk memulai validasi.</p>
        </div>
      )}

      {hasil && (
        <>
          {/* 2. Hasil analitik validasi (dipindah ke urutan ke-2, sebelum peta & tabel) */}
          <HasilAnalitikValidasi
            analitik={analitik}
            loading={analitikLoading}
            error={analitikError}
            open={analitikOpen}
            onToggle={() => setAnalitikOpen((o) => !o)}
          />

          {/* 3 & 4 SENGAJA baru dirender setelah proses "2. Hasil Analitik
              Validasi" selesai (analitikLoading == false) — supaya peta &
              tabel detail tidak langsung tampil bareng section 2 yang masih
              menghitung lewat layanan Python. Ditunggu sampai selesai saja
              (bukan menunggu sukses), supaya kalau analitik gagal/error,
              section 3 & 4 tetap bisa tampil (tidak macet selamanya). */}
          {analitikLoading ? (
            <div className="card p-10 flex flex-col items-center justify-center text-center text-slate-400 gap-2">
              <p className="text-sm">Menunggu hasil "2. Hasil Analitik Validasi" selesai dihitung...</p>
            </div>
          ) : (
            <>
          {/* 3. Perbandingan visual peta (ringkasan perbandingan dihilangkan) */}
          <div className="card p-4 sm:p-5 space-y-3">
            <h2 className="font-semibold text-slate-800 text-sm">
              3. Perbandingan Visual Peta 
            </h2>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
             <MiniPetaAnomali
                key={hasil.project_a.kode}
                titik={hasil.peta.titik_a}
                sisi="a"
                judul={`Project Checker - ${hasil.project_a.nama}`}
                total={hasil.project_a.total_bidang}
                wmsProps={wmsPropsA}
              />
              <MiniPetaAnomali
                key={hasil.project_b.kode}
                titik={hasil.peta.titik_b}
                sisi="b"
                judul={`Project Validator - ${hasil.project_b.nama}`}
                total={hasil.project_b.total_bidang}
                wmsProps={wmsPropsB}
              />
            </div>
          </div>

          {/* 4. Tabel detail */}
          <div className="card p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-semibold text-slate-800 text-sm">
                4. Perbandingan Detail Anomali 
              </h2>
              <div className="flex items-center gap-2">
                <div className="relative">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    value={search}
                    onChange={(e) => { setSearch(e.target.value); setPage(1) }}
                    placeholder="Cari ID / NIB / Lokasi..."
                    className="text-sm border border-slate-300 rounded-lg pl-8 pr-3 py-2 w-56 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                  />
                </div>
                <div className="relative">
                  <button
                    onClick={() => setShowFilter((s) => !s)}
                    className={`flex items-center gap-1.5 text-sm border rounded-lg px-3 py-2 ${jenisFilter ? 'bg-blue-600 text-white border-blue-600' : 'border-slate-300 text-slate-600 hover:bg-slate-50'}`}
                  >
                    <Filter size={14} /> Filter
                  </button>
                  {showFilter && (
                    <div className="absolute right-0 mt-1 w-64 card p-3 z-[500] shadow-lg">
                      <p className="text-xs font-semibold text-slate-500 mb-2">Jenis Anomali</p>
                      <div className="space-y-1 max-h-56 overflow-y-auto">
                        <label className="flex items-center gap-2 text-sm text-slate-600">
                          <input type="radio" name="jenis" checked={jenisFilter === ''} onChange={() => { setJenisFilter(''); setPage(1) }} />
                          Semua Jenis
                        </label>
                        {jenisAnomaliOptions.map(([kode, label]) => (
                          <label key={kode} className="flex items-center gap-2 text-sm text-slate-600">
                            <input type="radio" name="jenis" checked={jenisFilter === kode} onChange={() => { setJenisFilter(kode); setPage(1) }} />
                            {label}
                          </label>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
                <button onClick={eksporCsv} className="flex items-center gap-1.5 text-sm border border-slate-300 rounded-lg px-3 py-2 text-slate-600 hover:bg-slate-50">
                  <Download size={14} /> Ekspor CSV
                </button>
                <button
                  onClick={eksporPdf}
                  disabled={cetakLoading}
                  className="flex items-center gap-1.5 text-sm border border-slate-300 rounded-lg px-3 py-2 text-slate-600 hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed"
                  title="Buat laporan PDF (mengikuti dialog cetak browser — pilih 'Simpan sebagai PDF')"
                >
                  <FileDown size={14} /> {cetakLoading ? 'Menyiapkan...' : 'Ekspor PDF'}
                </button>
              </div>
            </div>

            {/* Tabs */}
            <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 -mb-px">
              {TAB_LIST.map((t) => (
                <button
                  key={t.key}
                  onClick={() => { setTab(t.key); setPage(1) }}
                  className={`flex items-center gap-1.5 text-sm font-medium px-3 py-2.5 border-b-2 -mb-px ${
                    tab === t.key ? 'border-blue-600 text-blue-600' : 'border-transparent text-slate-500 hover:text-slate-700'
                  }`}
                >
                  <span className={`w-1.5 h-1.5 rounded-full ${t.dot}`} />
                  {t.label} ({formatNumber(hasil.jumlah_per_tab[t.key] || 0)})
                </button>
              ))}
            </div>

            {/* Table */}
            <div className="overflow-x-auto -mx-1">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-slate-500 border-b border-slate-100">
                    <th className="px-3 py-2 font-medium">Status</th>
                    <th className="px-3 py-2 font-medium">ID Anomali Checker</th>
                    <th className="px-3 py-2 font-medium">ID Anomali Validator</th>
                    <ThSort label="NIB" kolom="nib" sortBy={sortBy} sortDir={sortDir} onSort={toggleSort} />
                    <ThSort label="Lokasi" kolom="lokasi" sortBy={sortBy} sortDir={sortDir} onSort={toggleSort} />
                    <ThSort label="Luas Checker (m²)" kolom="luas_a" sortBy={sortBy} sortDir={sortDir} onSort={toggleSort} alignRight />
                    <ThSort label="Luas Validator (m²)" kolom="luas_b" sortBy={sortBy} sortDir={sortDir} onSort={toggleSort} alignRight />
                    <ThSort label="Selisih Luas" kolom="selisih_luas" sortBy={sortBy} sortDir={sortDir} onSort={toggleSort} alignRight />
                    <ThSort label="Perbedaan (%)" kolom="perbedaan_persen" sortBy={sortBy} sortDir={sortDir} onSort={toggleSort} alignRight />
                    <th className="px-3 py-2 font-medium">Jenis Anomali</th>
                    <th className="px-3 py-2 font-medium">Cocok Jenis</th>
                    <th className="px-3 py-2 font-medium text-center">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {hasil.data.length === 0 && (
                    <tr><td colSpan={12} className="text-center text-slate-400 py-8">Tidak ada data untuk tab/filter ini.</td></tr>
                  )}
                  {hasil.data.map((row, i) => (
                    <tr key={i} className="border-b border-slate-50 hover:bg-slate-50/60">
                      <td className="px-3 py-2.5">
                        <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${STATUS_BADGE[row.status]}`}>
                          {STATUS_LABEL[row.status]}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-slate-700">{row.id_anomali_a || '-'}</td>
                      <td className="px-3 py-2.5 text-slate-700">{row.id_anomali_b || '-'}</td>
                      <td className="px-3 py-2.5 text-slate-500">{row.nib || '-'}</td>
                      <td className="px-3 py-2.5 text-slate-600">{row.lokasi}</td>
                      <td className="px-3 py-2.5 text-right text-slate-700">{row.luas_a != null ? formatNumber(row.luas_a) : '-'}</td>
                      <td className="px-3 py-2.5 text-right text-slate-700">{row.luas_b != null ? formatNumber(row.luas_b) : '-'}</td>
                      <td className="px-3 py-2.5 text-right text-slate-700">{row.selisih_luas != null ? formatNumber(row.selisih_luas) : '-'}</td>
                      <td className="px-3 py-2.5 text-right text-slate-700">{row.perbedaan_persen != null ? formatPercent(row.perbedaan_persen) : '-'}</td>
                      <td className="px-3 py-2.5 text-slate-600">{(row.jenis_anomali_label || []).join(', ') || '-'}</td>
                      <td className="px-3 py-2.5">
                        {row.jenis_cocok == null ? (
                          <span className="text-slate-400">-</span>
                        ) : row.jenis_cocok ? (
                          <span className="inline-flex px-2 py-0.5 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700">Sama</span>
                        ) : (
                          <span className="inline-flex px-2 py-0.5 rounded-full text-xs font-medium bg-amber-50 text-amber-700">Berbeda</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        <button
                          onClick={() => setSelectedRow(row)}
                          title="Lihat detail: rincian 7 jenis anomali (chart) & lokasi di peta"
                          className="text-slate-400 hover:text-blue-600"
                        >
                          <Eye size={16} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Pagination */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <p className="text-xs text-slate-500">
                Menampilkan {hasil.data.length === 0 ? 0 : (meta.current_page - 1) * meta.per_page + 1}
                {' - '}
                {Math.min(meta.current_page * meta.per_page, meta.total)} dari {formatNumber(meta.total)} data
              </p>
              <div className="flex items-center gap-1">
                <button
                  disabled={meta.current_page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="w-8 h-8 flex items-center justify-center rounded-lg border border-slate-300 text-slate-500 disabled:opacity-40"
                >
                  <ChevronLeft size={14} />
                </button>
                <span className="text-xs text-slate-500 px-2">Hal. {meta.current_page} / {meta.last_page}</span>
                <button
                  disabled={meta.current_page >= meta.last_page}
                  onClick={() => setPage((p) => Math.min(meta.last_page, p + 1))}
                  className="w-8 h-8 flex items-center justify-center rounded-lg border border-slate-300 text-slate-500 disabled:opacity-40"
                >
                  <ChevronRight size={14} />
                </button>
              </div>
            </div>
          </div>
            </>
          )}

          {/* Footer info + aksi cepat (duplikat tombol utama supaya tetap mudah
              dijangkau setelah men-scroll melewati section analitik). */}
          <div className="card p-4 flex flex-wrap items-center justify-between gap-3">
            <p className="flex items-start gap-2 text-xs text-slate-500 max-w-2xl">
              <Info size={14} className="text-slate-400 shrink-0 mt-0.5" />
              Validasi dilakukan berdasarkan wilayah yang sama dengan metode perbandingan geospasial dan analisis statistik untuk mengukur akurasi deteksi anomali.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={bukaRiwayat}
                className="flex items-center gap-1.5 text-sm border border-slate-300 rounded-lg px-3 py-2 text-slate-600 hover:bg-slate-50"
              >
                <History size={14} /> Riwayat Validasi
              </button>
              <button
                onClick={eksporPdf}
                disabled={cetakLoading}
                className="flex items-center gap-1.5 text-sm bg-blue-600 hover:bg-blue-700 text-white font-medium rounded-lg px-3.5 py-2 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <FileDown size={14} /> {cetakLoading ? 'Menyiapkan...' : 'Ekspor PDF (Analitik Report)'}
              </button>
              <button onClick={eksporCsv} className="flex items-center gap-1.5 text-sm border border-slate-300 rounded-lg px-3 py-2 text-slate-600 hover:bg-slate-50">
                <Download size={14} /> Ekspor CSV
              </button>
            </div>
          </div>
        </>
      )}

      <DetailDrawer
        key={selectedRow?.id_anomali_a || selectedRow?.id_anomali_b || 'none'}
        row={selectedRow}
        onClose={() => setSelectedRow(null)}
        geoserverA={hasil?.geoserver}
        geoserverB={hasil?.geoserver_validasi}
      />

      <RiwayatValidasiModal
        open={riwayatOpen}
        onClose={() => { setRiwayatOpen(false); setRiwayatDetail(null); setRiwayatKonfirmasiId(null) }}
        data={riwayatData}
        loading={riwayatLoading}
        error={riwayatError}
        onGantiHalaman={muatRiwayat}
        detail={riwayatDetail}
        detailLoading={riwayatDetailLoading}
        onLihatDetail={lihatDetailRiwayat}
        onTutupDetail={() => setRiwayatDetail(null)}
        onHapus={hapusRiwayat}
        hapusId={riwayatHapusId}
        konfirmasiId={riwayatKonfirmasiId}
      />

      {/* Laporan cetak (PDF via window.print) — dirender terus di luar layar
          begitu `hasil` ada, supaya peta di dalamnya siap kapan saja tombol
          "Ekspor PDF" ditekan. Lihat LaporanCetakValidator.jsx. */}
      <LaporanCetakValidator
        hasil={hasil}
        wmsPropsA={wmsPropsA}
        wmsPropsB={wmsPropsB}
        rekapJenis={rekapJenisLaporan}
        totalLuas={totalLuasLaporan}
        nomorLaporan={nomorLaporan}
        analitik={analitik}
      />
    </main>
  )
}
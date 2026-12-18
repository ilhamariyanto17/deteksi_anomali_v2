import { useEffect, useMemo, useState } from 'react'
import { Database, ShieldCheck, AlertTriangle, PieChart as PieIcon, ClipboardCheck, Clock, Trophy, ChevronRight, MapPin } from 'lucide-react'
import Topbar from '../components/Topbar.jsx'
import StatCard from '../components/StatCard.jsx'
import AnomaliBarChart from '../components/AnomaliBarChart.jsx'
import TrendAnomaliChart from '../components/TrendAnomaliChart.jsx'
import ProgressBar from '../components/ProgressBar.jsx'
import MapView from '../components/MapView.jsx'
import { apiGet, apiGetPetaLayers, apiGetPetaRingkasanProject } from '../api/client.js'
import { buildWmsLayerProps } from '../api/geoserver.js'
import { formatNumber, formatPercent } from '../utils/format.js'
import { useAuth } from '../auth/AuthContext.jsx'

const ALUR_ICON_COLOR = {
  Detected: 'bg-red-100 text-red-600',
  Verified: 'bg-amber-100 text-amber-600',
  Assigned: 'bg-blue-100 text-blue-600',
  Corrected: 'bg-emerald-100 text-emerald-600',
  Approved: 'bg-emerald-600 text-white',
}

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
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [errorBeranda, setErrorBeranda] = useState('')
  const [muatUlang, setMuatUlang] = useState(0)

  const [layers, setLayers] = useState(null)
  const [projectPins, setProjectPins] = useState([])
  const [pinsLoading, setPinsLoading] = useState(true)

  const [selectedProjectId, setSelectedProjectId] = useState('') // '' = Semua Project (seluruh kantah)
  // Kategori (jenis) anomali yang dipilih di kartu "Distribusi 7 Kategori
  // Anomali" (lihat AnomaliBarChart) — null = tampilkan semua kategori.
  // Dipilihnya kategori di sini ikut menyaring peta lewat CQL_FILTER WMS,
  // BUKAN cuma tampilan kartunya saja.
  const [selectedKategoriKode, setSelectedKategoriKode] = useState(null)
  // flyTo ke lokasi satu project begitu dipilih (dari pin ATAU dropdown
  // Topbar) — menggantikan fitBounds berbasis geometry WFS lama, karena
  // sekarang bidang tanahnya digambar GeoServer (WMS), bukan diunduh
  // sebagai GeoJSON ke browser.
  const [focus, setFocus] = useState(null)

  // Konfigurasi GeoServer + daftar project (dataset) milik kantah user —
  // dimuat sekali di awal. `ringkasan-project` SUDAH ter-isolasi per kantah
  // di backend (lihat PetaController::ringkasanProject), jadi dropdown ini
  // otomatis hanya berisi project milik kantah user (admin: semua project).
  useEffect(() => {
    let mounted = true
    Promise.all([apiGetPetaLayers(), apiGetPetaRingkasanProject()])
      .then(([layersData, pins]) => {
        if (!mounted) return
        setLayers(layersData)
        setProjectPins(pins ?? [])
      })
      .catch(() => {})
      .finally(() => { if (mounted) setPinsLoading(false) })
    return () => { mounted = false }
  }, [])

  // Ringkasan statistik beranda — dipanggil ulang tiap kali project yang
  // dipilih berubah (dashboard jadi interaktif per project), sesuai
  // isolasi kantah yang sama seperti sebelumnya (lihat BerandaController).
  useEffect(() => {
    let mounted = true
    setLoading(true)
    setErrorBeranda('')
    apiGet('/beranda', selectedProjectId ? { dataset_id: selectedProjectId } : {}).then((beranda) => {
      if (!mounted) return
      setData(beranda)
      setLoading(false)
    }).catch((e) => {
      // Sebelumnya tanpa catch: kalau request gagal/timeout, halaman terus "Memuat data dashboard..." selamanya.
      if (!mounted) return
      setErrorBeranda(
        e?.code === 'ECONNABORTED'
          ? 'Memuat data dashboard terlalu lama (timeout).'
          : (e?.response?.data?.message || e?.message || 'Gagal memuat data dashboard.')
      )
      setLoading(false)
    })
    return () => { mounted = false }
  }, [selectedProjectId, muatUlang])

  // Peta sebaran: SELALU dirender lewat WMS GeoServer (raster, digambar
  // server) — TIDAK lagi mengunduh geometry lewat WFS untuk diwarnai manual
  // di browser berdasar tingkat_keparahan (tinggi/sedang/rendah). Warna
  // bidang tanah di peta murni mengikuti style/SLD yang sama dipakai
  // halaman Peta (WebGIS) admin, jadi satu sumber kebenaran visual.
  //
  // Mode "Semua Project": WMS menampilkan seluruh bidang yang boleh dilihat
  // user (discope kantah), PLUS pin ringkasan per project supaya tetap bisa
  // diklik untuk fokus ke satu project (MapView mendukung WMS + pin
  // sekaligus, lihat components/MapView.jsx). Mode "satu project dipilih":
  // WMS difilter ke dataset_id itu saja, pin disembunyikan.
  const geoserverConfig = layers?.geoserver
  // Layer KEDUA (data validator, tabel shp_features_validasi) — SEBELUMNYA
  // tidak pernah dirender di peta Beranda (hanya layers?.geoserver / checker
  // yang dipakai), padahal BerandaController sudah menghitung statistik dari
  // GABUNGAN kedua tabel. Akibatnya bidang tanah hasil impor user ber-type
  // "validator" tidak pernah tampak di peta pratinjau Beranda, walau sudah
  // ikut terhitung di kartu ringkasan. Pola ini SAMA persis dengan
  // pages/admin/Peta.jsx (lihat wmsConfigValidasi di sana).
  //
  // Sejak statistik Beranda ikut disaring per `type` user (lihat
  // BerandaController::modelClasses — checker hanya shp_features, validator
  // hanya shp_features_validasi, admin tetap gabungan keduanya), peta di
  // sini WAJIB ikut aturan yang sama. Kalau tidak, checker akan melihat
  // bidang tanah validator tergambar di peta padahal sama sekali tidak ikut
  // dihitung di kartu statistik/chart di sebelahnya — membingungkan &
  // kelihatan seperti data tidak sinkron.
  const tampilkanLayerChecker = !user?.type || user.type === 'checker' || user.type === 'operator' || user.type === 'admin'
  const tampilkanLayerValidator = !user?.type || user.type === 'validator' || user.type === 'admin'
  const geoserverConfigValidasi = tampilkanLayerValidator ? layers?.geoserver_validasi : null

  const cqlProject = useMemo(
    () => (selectedProjectId ? `dataset_id=${Number(selectedProjectId)}` : null),
    [selectedProjectId]
  )

  // Kolom boolean scalar (mis. anomali_overlap_gap) dari kode kategori yang
  // dipilih di kartu "Distribusi 7 Kategori Anomali" — sumbernya SAMA dengan
  // GET /peta/layers (field jenis_anomali[].kolom), dipakai juga di
  // pages/admin/Peta.jsx#cqlJenisAnomali, supaya tidak dobel logika.
  const cqlKategoriAnomali = useMemo(() => {
    if (!selectedKategoriKode) return null
    const kolom = layers?.jenis_anomali?.find((j) => j.kode === selectedKategoriKode)?.kolom
    return kolom ? `${kolom} = true` : null
  }, [selectedKategoriKode, layers])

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
    if (errorBeranda && !loading) {
      return (
        <div className="flex-1 flex flex-col items-center justify-center gap-2 text-sm text-red-500">
          <span>{errorBeranda}</span>
          <button type="button" className="underline" onClick={() => setMuatUlang((n) => n + 1)}>Coba lagi</button>
        </div>
      )
    }
    return (
      <div className="flex-1 flex items-center justify-center text-slate-400 text-sm">Memuat data dashboard...</div>
    )
  }

  const { summary, distribusi_anomali, top_kecamatan, trend_anomali, ranking_prioritas, alur_pemeriksaan, insight, indeks_prioritas } = data
  const maxKecamatan = top_kecamatan.length ? Math.max(...top_kecamatan.map((k) => k.total_anomali)) : 0

  return (
    <>
      <Topbar
        title="GeoDashboard Anomali Bidang Tanah"
        subtitle="Badan Pertanahan Nasional"
        projectFilter={{
          options: projectOptions,
          value: selectedProjectId,
          onChange: setSelectedProjectId,
          loading: pinsLoading,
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

    <StatCard
      icon={ShieldCheck}
      color="green"
      label="Bidang Non-Anomali"
      value={formatNumber(summary.bidang_sehat)}
      sub={formatPercent(summary.bidang_sehat_pct)}
    />

    <StatCard
      icon={AlertTriangle}
      color="red"
      label="Bidang Anomali"
      value={formatNumber(summary.bidang_anomali)}
      sub={formatPercent(summary.bidang_anomali_pct)}
    />

    <StatCard
      icon={ClipboardCheck}
      color="purple"
      label="Sudah Diperiksa"
      value={formatNumber(summary.sudah_diperiksa)}
      sub={`${formatPercent(summary.sudah_diperiksa_pct)} bidang`}
    />

    <StatCard
      icon={Clock}
      color="slate"
      label="Belum Diperiksa"
      value={formatNumber(summary.belum_diperiksa)}
      sub={formatPercent(summary.belum_diperiksa_pct)}
    />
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
                  {(user?.type === 'checker' || user?.type === 'operator') && (
                    <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-blue-50 text-blue-700">Data Checker</span>
                  )}
                  {user?.type === 'validator' && (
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
                        {distribusi_anomali.find((d) => d.kode === selectedKategoriKode)?.nama ?? selectedKategoriKode}
                      </span>
                    </>
                  )}
                </p>
              </div>
              <a href="/admin/peta" className="text-xs text-blue-600 font-medium flex items-center gap-0.5 hover:underline shrink-0">
                Buka WebGIS <ChevronRight size={14} />
              </a>
            </div>
            <div className="relative flex-1 min-h-[420px]">
            {pinsLoading ? (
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
                bbox={mapBbox}
                focus={focus}
                fitToData
                height="100%"
              />
              </div>
            )}
            </div>
          </div>

          <div className="space-y-4">
            <div className="card p-4">
              <h2 className="font-semibold text-slate-800 text-sm mb-3">Distribusi 7 Kategori Anomali</h2>
              <AnomaliBarChart
                data={distribusi_anomali}
                total={summary.bidang_anomali}
                selectedKode={selectedKategoriKode}
                onSelectKode={setSelectedKategoriKode}
              />
            </div>

            <div className="card p-4">
              <h2 className="font-semibold text-slate-800 text-sm mb-3">Top 10 Kecamatan</h2>
              {top_kecamatan.length === 0 ? (
                <p className="text-xs text-slate-400">Belum ada data anomali per kecamatan.</p>
              ) : (
                <ul className="space-y-2">
                  {top_kecamatan.map((k, i) => (
                    <li key={k.nama} className="flex items-center gap-2 text-xs">
                      <span className="w-4 text-slate-400 shrink-0">{i + 1}.</span>
                      <span className="w-16 shrink-0 text-slate-700 truncate">{k.nama}</span>
                      <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                        <div className="h-full bg-red-400 rounded-full" style={{ width: `${(k.total_anomali / maxKecamatan) * 100}%` }} />
                      </div>
                      <span className="w-14 text-right text-slate-500 shrink-0">{formatNumber(k.total_anomali)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>

        {/* Trend + indeks prioritas */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 card p-4">
            <h2 className="font-semibold text-slate-800 text-sm mb-1">Trend Anomali (6 Bulan Terakhir)</h2>
            <TrendAnomaliChart data={trend_anomali} />
          </div>
          <div className="card p-4 flex flex-col items-center justify-center text-center bg-gradient-to-br from-amber-50 to-white">
            <div className="w-12 h-12 rounded-full bg-amber-100 flex items-center justify-center text-amber-500 mb-2">
              <Trophy size={24} />
            </div>
            <p className="text-xs text-slate-500 mb-1">Wilayah dengan prioritas perbaikan tertinggi</p>
            <p className="text-lg font-bold text-slate-800">{indeks_prioritas.kecamatan ? `Kec. ${indeks_prioritas.kecamatan}` : '-'}</p>
            <p className="text-2xl font-bold text-red-500 mt-1">
              {indeks_prioritas.skor ?? '-'} <span className="text-sm text-slate-400 font-normal">/ 100</span>
            </p>
          </div>
        </div>

        {/* Ranking, alur, insight */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="card p-4 overflow-x-auto">
            <h2 className="font-semibold text-slate-800 text-sm mb-3">Ranking Prioritas Wilayah</h2>
            <table className="w-full text-xs">
              <thead>
                <tr className="text-slate-400 text-left border-b border-slate-100">
                  <th className="py-1.5 font-medium">#</th>
                  <th className="py-1.5 font-medium">Kecamatan</th>
                  <th className="py-1.5 font-medium text-right">Anomali</th>
                  <th className="py-1.5 font-medium text-right">Skor</th>
                </tr>
              </thead>
              <tbody>
                {ranking_prioritas.map((r, i) => (
                  <tr key={r.nama} className="border-b border-slate-50 last:border-0">
                    <td className="py-2 text-slate-400">{i + 1}</td>
                    <td className="py-2 text-slate-700 font-medium">{r.nama}</td>
                    <td className="py-2 text-right text-slate-500">{formatNumber(r.total_anomali)}</td>
                    <td className="py-2 text-right font-semibold text-red-500">{r.skor_prioritas}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="card p-4">
            <h2 className="font-semibold text-slate-800 text-sm mb-3">Alur Pemeriksaan &amp; Perbaikan Data</h2>
            <div className="space-y-3">
              {alur_pemeriksaan.map((a) => (
                <div key={a.status} className="flex items-center gap-3">
                  <span className={`w-8 h-8 rounded-full flex items-center justify-center text-[10px] font-bold shrink-0 ${ALUR_ICON_COLOR[a.status]}`}>
                    {a.persen.toFixed(0)}%
                  </span>
                  <div className="flex-1 min-w-0">
                    <div className="flex justify-between text-xs mb-0.5">
                      <span className="text-slate-600 font-medium">{a.label}</span>
                      <span className="text-slate-400">{formatNumber(a.jumlah)}</span>
                    </div>
                    <ProgressBar value={a.persen} colorClass="bg-blue-500" height="h-1.5" />
                  </div>
                </div>
              ))}
              <div className="pt-2 border-t border-slate-100">
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-slate-600 font-medium">Progres Perbaikan Keseluruhan</span>
                  <span className="font-semibold text-blue-600">{formatPercent(data.progres_perbaikan_pct, 1)}</span>
                </div>
                <ProgressBar value={data.progres_perbaikan_pct} colorClass="bg-blue-600" />
                <p className="text-[11px] text-slate-400 mt-1">Target Tahun 2024: {data.target_tahun_pct}%</p>
              </div>
            </div>
          </div>

          <div className="card p-4">
            <h2 className="font-semibold text-slate-800 text-sm mb-3">Insight &amp; Rekomendasi</h2>
            {insight.length === 0 ? (
              <p className="text-xs text-slate-400">Belum ada insight untuk cakupan data saat ini.</p>
            ) : (
              <ul className="space-y-3">
                {insight.map((text, i) => (
                  <li key={i} className="flex gap-2.5 text-xs text-slate-600 leading-relaxed">
                    <span className="w-5 h-5 rounded-md bg-blue-50 text-blue-600 flex items-center justify-center shrink-0 text-[10px] font-bold mt-0.5">
                      {i + 1}
                    </span>
                    {text}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </main>
    </>
  )
}
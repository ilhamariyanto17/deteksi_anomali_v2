import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { MapContainer, TileLayer, Rectangle } from 'react-leaflet'
import {
  BarChart3, Search, MapPinned, FileBarChart, ShieldCheck, Cpu, AlertTriangle, Filter,
  CheckCircle2, TrendingUp, Landmark, ClipboardCheck, Clock, Newspaper, ArrowRight, Quote,
  Layers, Info, FolderKanban, Eye, EyeOff,
} from 'lucide-react'
import PetaSebaranWilayah from '../../components/public/PetaSebaranWilayah.jsx'
import StatCard from '../../components/StatCard.jsx'
import AnomaliBarChart from '../../components/AnomaliBarChart.jsx'
import TrendAnomaliChart from '../../components/TrendAnomaliChart.jsx'
import AkurasiPerJenisTable from '../../components/AkurasiPerJenisTable.jsx'
import OverallAccuracyRing from '../../components/public/OverallAccuracyRing.jsx'
import { apiGet } from '../../api/client.js'
import { formatNumber, formatPercent } from '../../utils/format.js'

const HERO_ANOMALI_BOUNDS = [
  [[-6.905, 107.615], [-6.895, 107.628]],
  [[-6.918, 107.632], [-6.910, 107.641]],
  [[-6.928, 107.610], [-6.920, 107.620]],
]

const FEATURES = [
  { icon: Search, color: 'bg-blue-100 text-blue-600', title: 'Deteksi Anomali Otomatis', desc: 'Sistem mendeteksi ketidaksesuaian data secara otomatis dan cepat.' },
  { icon: MapPinned, color: 'bg-emerald-100 text-emerald-600', title: 'Visualisasi Peta Interaktif', desc: 'Peta interaktif menampilkan lokasi anomali secara jelas dan detail.' },
  { icon: FileBarChart, color: 'bg-amber-100 text-amber-600', title: 'Laporan & Monitoring', desc: 'Pantau hasil deteksi dan unduh laporan dengan mudah.' },
  { icon: ShieldCheck, color: 'bg-purple-100 text-purple-600', title: 'Keamanan Data Terjamin', desc: 'Data terenkripsi dan dikelola sesuai standar keamanan BPN.' },
]

const PERIODE_OPTIONS = [
  { value: 'minggu_ini', label: 'Minggu Ini' },
  { value: 'bulan_ini', label: 'Bulan Ini' },
  { value: 'tahun_ini', label: 'Tahun Ini' },
]

/** Dropdown "Sumber Data" pada peta Perkantah — default "checker" (subset
 *  data yang lebih kecil/sudah diverifikasi), baru bisa dipindah ke
 *  "validator" secara manual. Dikirim sebagai parameter `tipe` ke seluruh
 *  endpoint /publik/sebaran-kantah, /publik/project-markers,
 *  /publik/ringkasan-bidang & /publik/project-terbaru (lihat
 *  PublikController::modelFiturUntukTipe()), menggantikan perilaku
 *  sebelumnya yang selalu menggabungkan checker+validator sekaligus. */
const TIPE_DATA_OPTIONS = [
  { value: 'checker', label: 'Checker' },
  { value: 'validator', label: 'Validator' },
]

const BERITA = [
  {
    title: 'Percepatan Sertifikasi Tanah Melalui Deteksi Anomali Berbasis AI',
    date: '28 Juni 2026',
    desc: 'Kementerian ATR/BPN memperluas cakupan sistem deteksi anomali ke seluruh kantor pertanahan guna mempercepat validasi data bidang tanah.',
  },
  {
    title: 'Kolaborasi Lintas Kementerian untuk Data Pertanahan Terpadu',
    date: '15 Juni 2026',
    desc: 'Integrasi data spasial antar-instansi ditingkatkan untuk mengurangi tumpang tindih pemanfaatan ruang dan bidang tanah.',
  },
  {
    title: 'Capaian Penyelesaian Anomali Bidang Tanah Semester I 2026',
    date: '2 Juni 2026',
    desc: 'Lebih dari 35% temuan anomali telah ditindaklanjuti hingga tahap disetujui pada semester pertama tahun ini.',
  },
]

/** Warna dot per kode kategori anomali di kartu "Rincian Bidang Anomali" — sama dengan palet BerandaController::WARNA_JENIS_ANOMALI di backend. */
const WARNA_KATEGORI = {
  overlap_gap: '#E53935',
  non_bidang: '#8E24AA',
  luar_adm: '#3949AB',
  bidang_tdk_tepat: '#00897B',
  luas_tdk_sesuai_su: '#FB8C00',
  bentuk_tdk_seragam: '#6D4C41',
  luas_tdk_wajar: '#546E7A',
}

export default function LandingBeranda() {
  const navigate = useNavigate()
  const [search, setSearch] = useState('')
  const [periode, setPeriode] = useState('bulan_ini')
  // Sumber data peta Perkantah — checker/validator (lihat TIPE_DATA_OPTIONS).
  const [tipeData, setTipeData] = useState('checker')
  const [ringkasan, setRingkasan] = useState(null)
  const [beranda, setBeranda] = useState(null)

  // Peta "Sebaran Kantor Pertanahan (Perkantah) BPN" — kantah yang sedang
  // dipilih (klik marker di peta), null = ringkasan nasional (seluruh
  // kantah). Mengganti panel kanan ke data KANTAH itu begitu dipilih (lihat
  // PetaSebaranKantah.jsx#onSelectKantah).
  const [selectedKantah, setSelectedKantah] = useState(null)
  // Satu project (pin) yang dipilih SETELAH peta di-zoom ke kantah-nya dan
  // seluruh pin project-nya kelihatan (lihat PetaSebaranKantah.jsx#pilihProject
  // via onSelectProject) — menyempitkan panel "Ringkasan Bidang Tanah" lagi
  // dari level kantah ke level project itu saja. null = belum ada project
  // dipilih (tampilkan ringkasan kantah, atau nasional kalau kantah pun
  // belum dipilih).
  const [selectedProject, setSelectedProject] = useState(null)
  const [ringkasanBidang, setRingkasanBidang] = useState(null)
  const [projectTerbaru, setProjectTerbaru] = useState([])
  // Tombol mata di kartu "Bidang Anomali" — buka/tutup rincian Anomali Bidang
  // Sistematis vs Non Sistematis (dari keterangan bidang tidak tepat), keduanya langsung
  // tampil sekaligus begitu dibuka (lihat ringkasanBidang.bisa_diperbaiki).
  const [showKategoriBidang, setShowKategoriBidang] = useState(false)
  // Kartu "Overall Accuracy" di bawah peta — HANYA terisi (dan HANYA
  // ditampilkan, lihat JSX) begitu sebuah kantah diklik di peta.
  const [akurasiKantah, setAkurasiKantah] = useState(null)

  useEffect(() => {
    apiGet('/publik/ringkasan', { periode }).then(setRingkasan)
  }, [periode])

  useEffect(() => {
    apiGet('/beranda').then(setBeranda)
  }, [])

  useEffect(() => {
    // `dataset_id` (project terpilih) lebih spesifik daripada `kantah_id` —
    // kirim salah satu saja, sesuai dukungan PublikController::ringkasanBidang.
    const scope = selectedProject
      ? { dataset_id: selectedProject.dataset_id }
      : selectedKantah
        ? { kantah_id: selectedKantah.id }
        : {}
    const params = { tipe: tipeData, ...scope }
    apiGet('/publik/ringkasan-bidang', params).then(setRingkasanBidang).catch(() => {})
    apiGet('/publik/project-terbaru', { ...params, limit: 4 }).then(setProjectTerbaru).catch(() => {})
  }, [selectedKantah, selectedProject, tipeData])

  // Overall Accuracy — hanya dimuat kalau sebuah kantah sedang dipilih di
  // peta (klik marker-nya), sesuai permintaan: muncul di bawah peta begitu
  // kantor tanah-nya diklik. Kembali kosong (kartu disembunyikan) begitu
  // kantah dilepas (kembali ke tampilan nasional).
  useEffect(() => {
    if (!selectedKantah) {
      setAkurasiKantah(null)
      return
    }
    apiGet('/publik/akurasi-kantah', { kantah_id: selectedKantah.id }).then(setAkurasiKantah).catch(() => setAkurasiKantah(null))
  }, [selectedKantah])

  return (
    <>
      {/* Hero */}
      <section className="relative bg-navy-900 overflow-hidden">
        <div className="max-w-[1600px] mx-auto px-6 lg:px-10 py-14 lg:py-20 grid grid-cols-1 lg:grid-cols-2 gap-10 items-center">
          <div>
            <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold text-white leading-tight">
              Website Deteksi Anomali <br className="hidden sm:block" /> Bidang Tanah BPN
            </h1>
            <div className="w-14 h-1 bg-amber-500 my-5 rounded-full" />
            <p className="text-slate-300 text-sm sm:text-base leading-relaxed max-w-xl">
              Sistem berbasis teknologi untuk mendeteksi potensi anomali pada bidang tanah guna
              mendukung tata kelola pertanahan yang transparan, akurat, dan terpercaya.
            </p>
            <button
              onClick={() => navigate('/deteksi-anomali')}
              className="mt-7 inline-flex items-center gap-2 bg-amber-500 hover:bg-amber-600 text-navy-900 font-semibold text-sm px-6 py-3 rounded-lg transition-colors"
            >
              <BarChart3 size={18} /> Mulai Deteksi Anomali
            </button>
          </div>

          <div className="relative rounded-2xl overflow-hidden border border-white/10 h-64 sm:h-80 lg:h-[360px]">
            <MapContainer center={[-6.917, 107.622]} zoom={15} className="h-full w-full" zoomControl={false} dragging={false} scrollWheelZoom={false} doubleClickZoom={false} touchZoom={false}>
              <TileLayer attribution='&copy; Esri' url="/tiles/esri/{z}/{x}/{y}" />
              {HERO_ANOMALI_BOUNDS.map((b, i) => (
                <Rectangle key={i} bounds={b} pathOptions={{ color: '#DC2626', weight: 2, fillColor: '#DC2626', fillOpacity: 0.45 }} />
              ))}
            </MapContainer>

            <div className="absolute top-4 right-4 bg-red-600 text-white text-xs font-semibold px-3 py-1.5 rounded-lg shadow-lg flex items-center gap-1.5 pointer-events-none">
              <AlertTriangle size={14} /> Anomali Terdeteksi
            </div>

            <div className="absolute bottom-4 left-4 right-4 sm:right-auto sm:w-72 bg-navy-900/95 border border-white/10 rounded-xl p-4 flex gap-3 pointer-events-none">
              <div className="w-9 h-9 rounded-lg bg-blue-500/20 text-blue-400 flex items-center justify-center shrink-0">
                <Cpu size={18} />
              </div>
              <div>
                <p className="text-white text-sm font-semibold">Analisis Cerdas</p>
                <p className="text-slate-400 text-[11px] leading-relaxed mt-0.5">
                  Menggunakan algoritma AI untuk mendeteksi ketidaksesuaian data bidang tanah.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Feature cards */}
      <section className="max-w-[1600px] mx-auto px-6 lg:px-10 -mt-8 relative z-10">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {FEATURES.map((f) => (
            <div key={f.title} className="card p-5">
              <div className={`w-11 h-11 rounded-xl flex items-center justify-center mb-3 ${f.color}`}>
                <f.icon size={20} />
              </div>
              <h3 className="font-semibold text-slate-800 text-sm">{f.title}</h3>
              <p className="text-xs text-slate-500 mt-1 leading-relaxed">{f.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Peta Sebaran Bidang Tanah — data ASLI, per provinsi / kab-kota / desa mengikuti zoom */}
      <section className="max-w-[1600px] mx-auto px-6 lg:px-10 py-14">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <h2 className="font-bold text-slate-900 text-lg flex items-center gap-2">
            <MapPinned size={20} className="text-blue-600" /> Peta Sebaran Bidang Tanah
          </h2>
          <div className="flex items-center gap-2">
            <div className="relative">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari provinsi, kabupaten/kota, atau desa..."
                className="text-sm border border-slate-300 rounded-lg pl-9 pr-3 py-2 w-72 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
              />
            </div>
            <label className="flex items-center gap-1.5 text-sm border border-slate-300 rounded-lg px-3 py-2 text-slate-600 hover:bg-slate-50 cursor-pointer">
              <Filter size={15} className="shrink-0" />
              <select
                value={tipeData}
                onChange={(e) => setTipeData(e.target.value)}
                className="bg-transparent focus:outline-none cursor-pointer"
                title="Sumber data yang ditampilkan di peta"
              >
                {TIPE_DATA_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </label>
            <button title="Tentang peta ini" className="w-9 h-9 flex items-center justify-center border border-slate-300 rounded-lg text-slate-500 hover:bg-slate-50 shrink-0">
              <Info size={15} />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-4 gap-4 items-start">
          <div className="xl:col-span-3">
            {/* Jumlah bidang tanah per Provinsi / Kab-Kota / Desa, berganti
                level mengikuti zoom (lihat PetaSebaranWilayah.jsx). Peta
                sebaran Perkantah lama masih ada di PetaSebaranKantah.jsx. */}
            <PetaSebaranWilayah
              height="600px"
              search={search}
              tipe={tipeData}
            />

            {/* Overall Accuracy — PERSIS di bawah peta (kolom yang sama,
                lebar kiri-kanannya otomatis mengikuti lebar peta, jadi tidak
                jomplang), hanya muncul begitu kantor tanah (kantah) diklik
                di peta. Disembunyikan lagi kalau kembali ke tampilan
                nasional (kantah dilepas), lihat effect akurasiKantah di atas. */}
            {selectedKantah && (
              <div className="mt-4">
                <AkurasiPerJenisTable akurasi={akurasiKantah} />
              </div>
            )}
          </div>

          {/* Ringkasan Bidang Tanah — nasional secara default, berpindah ke
              kantah yang diklik/di-zoom di peta (lihat selectedKantah). */}
          <aside className="xl:col-span-1 space-y-4">
            <div className="card p-4">
              <div className="flex items-center justify-between mb-3">
                <h2 className="font-semibold text-slate-800 text-sm">Ringkasan Bidang Tanah</h2>
                {!selectedKantah && (
                  <select
                    value={periode}
                    onChange={(e) => setPeriode(e.target.value)}
                    className="text-xs border border-slate-300 rounded-lg px-2 py-1.5 text-slate-600 focus:outline-none"
                  >
                    {PERIODE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                  </select>
                )}
              </div>
              <p className="text-[11px] text-slate-400 mb-3 -mt-2">
                {selectedProject
                  ? `${selectedProject.nama} \u2022 ${selectedKantah?.nama ?? ''}`
                  : selectedKantah
                    ? selectedKantah.nama
                    : 'Seluruh Kantah se-Indonesia'}
              </p>

              {ringkasanBidang && (
                <div className="grid grid-cols-1 gap-2.5">
                  <div className="rounded-xl border border-slate-100 p-3 flex items-center gap-3">
                    <span className="w-9 h-9 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center shrink-0"><Layers size={17} /></span>
                    <div className="min-w-0">
                      <p className="text-[11px] text-slate-500">Total Bidang Tanah</p>
                      <p className="text-lg font-bold text-slate-800 leading-tight">{formatNumber(ringkasanBidang.summary.total_bidang)}</p>
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-100 p-3 flex items-center gap-3">
                    <span className="w-9 h-9 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0"><CheckCircle2 size={17} /></span>
                    <div className="min-w-0">
                      <p className="text-[11px] text-slate-500">Bidang Non Anomali</p>
                      <p className="text-lg font-bold text-emerald-600 leading-tight">{formatNumber(ringkasanBidang.summary.total_sehat)}</p>
                      <p className="text-[10px] text-slate-400">{formatPercent(ringkasanBidang.summary.sehat_pct)}</p>
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-100 p-3">
                    <div className="flex items-center gap-3">
                      <span className="w-9 h-9 rounded-lg bg-red-50 text-red-600 flex items-center justify-center shrink-0"><AlertTriangle size={17} /></span>
                      <div className="min-w-0 flex-1">
                        <p className="text-[11px] text-slate-500">Bidang Anomali</p>
                        <p className="text-lg font-bold text-red-600 leading-tight">{formatNumber(ringkasanBidang.summary.total_anomali)}</p>
                        <p className="text-[10px] text-slate-400">{formatPercent(ringkasanBidang.summary.anomali_pct)}</p>
                      </div>
                      {/* Tombol mata — buka/tutup rincian Sistematis (bisa
                          diperbaiki) & Non-Sistematis (belum bisa diperbaiki),
                          KEDUANYA tampil sekaligus begitu dibuka. */}
                      <button
                        type="button"
                        onClick={() => setShowKategoriBidang((v) => !v)}
                        title="Lihat rincian Sistematis / Non-Sistematis"
                        className="shrink-0 w-7 h-7 flex items-center justify-center rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition-colors"
                      >
                        {showKategoriBidang ? <EyeOff size={15} /> : <Eye size={15} />}
                      </button>
                    </div>

                    {showKategoriBidang && (
                      <div className="mt-3 pt-3 border-t border-slate-100 space-y-2">
                        <div className="flex items-center justify-between text-xs gap-2">
                          <span className="text-slate-500">Anomali Bidang <span className="text-slate-700 font-medium">Sistematis</span></span>
                          <span className="font-semibold text-slate-800 shrink-0">
                            {formatNumber(ringkasanBidang.bisa_diperbaiki?.sistematis?.jumlah ?? 0)}
                            <span className="text-slate-400 font-normal ml-1">
                              ({formatPercent(ringkasanBidang.bisa_diperbaiki?.sistematis?.persentase ?? 0)})
                            </span>
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-xs gap-2">
                          <span className="text-slate-500">Anomali Bidang <span className="text-slate-700 font-medium">Non Sistematis</span></span>
                          <span className="font-semibold text-slate-800 shrink-0">
                            {formatNumber(ringkasanBidang.bisa_diperbaiki?.non_sistematis?.jumlah ?? 0)}
                            <span className="text-slate-400 font-normal ml-1">
                              ({formatPercent(ringkasanBidang.bisa_diperbaiki?.non_sistematis?.persentase ?? 0)})
                            </span>
                          </span>
                        </div>
                        <p className="text-[10px] text-slate-400">
                          Persentase dari bidang tidak tepat ({formatNumber(ringkasanBidang.bisa_diperbaiki?.total ?? 0)}).
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="card p-4">
              <h2 className="font-semibold text-slate-800 text-sm mb-3">Rincian Bidang Anomali</h2>
              {!ringkasanBidang || ringkasanBidang.distribusi_anomali.every((d) => d.jumlah === 0) ? (
                <p className="text-xs text-slate-400">Belum ada anomali tercatat untuk cakupan ini.</p>
              ) : (
                <ol className="space-y-2.5">
                  {ringkasanBidang.distribusi_anomali.map((d, i) => (
                    <li key={d.kode} className="text-xs">
                      <div className="flex items-center gap-2.5">
                        <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: WARNA_KATEGORI[d.kode] ?? '#94A3B8' }} />
                        <span className="w-4 text-slate-400 shrink-0">{i + 1}.</span>
                        <span className="flex-1 text-slate-600 truncate">{d.nama}</span>
                        <span className="font-bold text-slate-800 shrink-0">{formatNumber(d.jumlah)}</span>
                        <span className="text-slate-400 shrink-0 w-12 text-right">{formatPercent(d.persentase, 2)}</span>
                      </div>
                      <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden mt-1 ml-[26px]">
                        <div className="h-full rounded-full" style={{ width: `${d.persentase}%`, backgroundColor: WARNA_KATEGORI[d.kode] ?? '#94A3B8' }} />
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </div>

            {/* Overall Accuracy — lingkaran persentase saja (tanpa badge
                "Sangat Baik" & tanpa rincian Benar/Salah), hanya muncul
                begitu kantor tanah (kantah) diklik di peta, sama seperti
                AkurasiPerJenisTable di bawah peta. */}
            {selectedKantah && <OverallAccuracyRing akurasi={akurasiKantah} />}
          </aside>
        </div>

        {/* Project Terbaru — mengikuti kantah yang sedang dipilih di peta */}
        <div className="mt-6">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-semibold text-slate-800 text-sm flex items-center gap-2">
              <FolderKanban size={17} className="text-blue-600" /> Project Terbaru
            </h3>
            <button onClick={() => navigate('/peta-anomali')} className="text-xs text-blue-600 font-medium flex items-center gap-0.5 hover:underline">
              Lihat Semua <ArrowRight size={13} />
            </button>
          </div>
          {projectTerbaru.length === 0 ? (
            <p className="text-xs text-slate-400">Belum ada project untuk cakupan ini.</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {projectTerbaru.map((p) => (
                <div key={p.id} className="card p-4">
                  <p className="font-semibold text-slate-800 text-sm truncate">{p.kantah_nama}</p>
                  <p className="text-xs text-slate-400 mt-0.5 truncate">{p.nama}</p>
                  <div className="flex items-center justify-between mt-3">
                    <p className="text-lg font-bold text-slate-800">{formatNumber(p.total_bidang)}</p>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-emerald-100 text-emerald-700">Aktif</span>
                  </div>
                  <p className="text-[11px] text-slate-400">bidang tanah</p>
                </div>
              ))}
            </div>
          )}
        </div>

        <p className="text-[11px] text-slate-400 mt-4">
          * Data berdasarkan integrasi sistem BPN per {new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: 'long', year: 'numeric' }).format(new Date())}.
        </p>
      </section>

      {/* Statistik nasional */}
      {/* {beranda && (
        <section className="max-w-[1600px] mx-auto px-6 lg:px-10 pb-4">
          <h2 className="font-bold text-slate-900 text-lg mb-4">Statistik Pertanahan Nasional</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <StatCard icon={Landmark} color="blue" label="Total Bidang" value={formatNumber(beranda.summary.total_bidang)} sub="Se-Indonesia" />
            <StatCard icon={ShieldCheck} color="green" label="Bidang Non-Anomali" value={formatNumber(beranda.summary.bidang_sehat)} sub={formatPercent(beranda.summary.bidang_sehat_pct)} />
            <StatCard icon={AlertTriangle} color="red" label="Bidang Anomali" value={formatNumber(beranda.summary.bidang_anomali)} sub={formatPercent(beranda.summary.bidang_anomali_pct)} />
            <StatCard icon={ClipboardCheck} color="purple" label="Sudah Diperiksa" value={formatNumber(beranda.summary.sudah_diperiksa)} sub={formatPercent(beranda.summary.sudah_diperiksa_pct)} />
            <StatCard icon={Clock} color="slate" label="Belum Diperiksa" value={formatNumber(beranda.summary.belum_diperiksa)} sub={formatPercent(beranda.summary.belum_diperiksa_pct)} />
            <StatCard icon={TrendingUp} color="amber" label="% Kualitas Data" value={formatPercent(beranda.summary.kualitas_data_pct)} sub="Data Berkualitas Baik" />
          </div>
        </section>
      )} */}

      {/* Distribusi & tren anomali */}
      {/* {beranda && (
        <section className="max-w-[1600px] mx-auto px-6 lg:px-10 py-8">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="card p-5">
              <h2 className="font-semibold text-slate-800 text-sm mb-3">Distribusi 7 Kategori Anomali</h2>
              <AnomaliBarChart data={beranda.distribusi_anomali} total={beranda.summary.bidang_anomali} />
            </div>
            <div className="card p-5">
              <h2 className="font-semibold text-slate-800 text-sm mb-1">Tren Anomali Nasional (6 Bulan Terakhir)</h2>
              <TrendAnomaliChart data={beranda.trend_anomali} />
              <p className="text-xs text-slate-500 mt-2 flex items-center gap-1.5">
                <TrendingUp size={14} className="text-emerald-600" />
                Progres perbaikan keseluruhan mencapai <b>{formatPercent(beranda.progres_perbaikan_pct, 1)}</b> dari target {beranda.target_tahun_pct}% tahun ini.
              </p>
            </div>
          </div>
        </section>
      )} */}

      {/* Berita & update */}
      <section className="max-w-[1600px] mx-auto px-6 lg:px-10 pb-8">
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-bold text-slate-900 text-lg flex items-center gap-2">
            <Newspaper size={20} className="text-blue-600" /> Berita &amp; Update Terbaru
          </h2>
          <button onClick={() => navigate('/informasi/tentang')} className="text-sm text-blue-600 font-medium hover:underline flex items-center gap-1">
            Lihat semua <ArrowRight size={14} />
          </button>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {BERITA.map((b) => (
            <div key={b.title} className="card p-5">
              <p className="text-[11px] text-slate-400 font-medium mb-1.5">{b.date}</p>
              <h3 className="font-semibold text-slate-800 text-sm leading-snug">{b.title}</h3>
              <p className="text-xs text-slate-500 mt-2 leading-relaxed">{b.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Kutipan / komitmen layanan */}
      <section className="max-w-[1600px] mx-auto px-6 lg:px-10 pb-14">
        <div className="bg-slate-50 border border-slate-200 rounded-2xl p-8 flex flex-col sm:flex-row items-center gap-5 text-center sm:text-left">
          <Quote size={32} className="text-blue-600 shrink-0" />
          <p className="text-sm text-slate-600 leading-relaxed max-w-3xl">
            &ldquo;Melalui deteksi anomali berbasis teknologi, Kementerian ATR/BPN berkomitmen menghadirkan
            data pertanahan yang lebih transparan, akurat, dan mudah diakses oleh seluruh masyarakat
            Indonesia, sejalan dengan semangat <b>Melayani, Profesional, Terpercaya</b>.&rdquo;
          </p>
        </div>
      </section>
    </>
  )
}
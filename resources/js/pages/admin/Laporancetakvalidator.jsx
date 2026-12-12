import { useMemo } from 'react'
import { MapContainer, TileLayer, WMSTileLayer, ScaleControl } from 'react-leaflet'
import {
  PieChart, Pie, Cell, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, Legend, LabelList,
} from 'recharts'
import { CheckCircle2, AlertTriangle } from 'lucide-react'
import { formatNumber, formatArea, formatPercent } from '../../utils/format.js'

/**
 * Laporan cetak "Analitik Validasi Anomali Bidang" — dirender SELALU di DOM
 * (diposisikan di luar layar, bukan display:none, supaya peta Leaflet tetap
 * punya ukuran nyata & tile-nya sempat termuat) begitu ada `hasil`
 * perbandingan. Saat tombol "Ekspor PDF" ditekan, Validator.jsx memanggil
 * window.print() — trik CSS `@media print` di bawah ini yang menyembunyikan
 * SELURUH isi halaman lain dan hanya menampilkan #laporan-cetak-root, supaya
 * user tinggal pilih "Simpan sebagai PDF" di dialog print browser.
 *
 * Kenapa bukan html2canvas/jsPDF? Peta di sini memakai tile WMS/OSM dari
 * server eksternal yang umumnya TIDAK mengirim header CORS — canvas capture
 * (html2canvas) akan menghasilkan peta kosong/putih untuk kasus begini.
 * Print-to-PDF bawaan browser tidak punya masalah itu karena mencetak DOM
 * asli, bukan membaca ulang pixel dari canvas.
 */

const WARNA_DONUT = {
  tumpang_tindih: '#8B5CF6', // ungu — Sama-sama Anomali
  unik_a: '#2563EB', // biru — Hanya Plugin
  unik_b: '#10B981', // hijau — Hanya Manual
  terlewat_plugin: '#EF4444', // merah — Perbedaan Data
  sehat_keduanya: '#94A3B8', // abu — Sehat di Keduanya
}

const LABEL_DONUT = {
  tumpang_tindih: 'Sama-sama Anomali',
  unik_a: 'Hanya Plugin',
  unik_b: 'Hanya Manual',
  terlewat_plugin: 'Perbedaan Data',
  sehat_keduanya: 'Non-Anomali di Keduanya',
}

/** Kartu metrik kecil versi cetak (padanan KartuMetrik di layar, tapi ukuran dikompakkan untuk A4). */
function kartuMetrikCetak(label, value, warna = 'slate') {
  const TONE = {
    emerald: 'bg-emerald-50 text-emerald-700',
    amber: 'bg-amber-50 text-amber-700',
    red: 'bg-red-50 text-red-700',
    blue: 'bg-blue-50 text-blue-700',
    slate: 'bg-slate-50 text-slate-700',
  }
  return (
    <div className={`rounded-md px-2.5 py-2 ${TONE[warna] || TONE.slate}`}>
      <p className="text-[9px] font-medium uppercase tracking-wide opacity-70">{label}</p>
      <p className="text-[15px] font-bold mt-0.5">{value}</p>
    </div>
  )
}

function baris(label, value, bold = false) {
  return (
    <div className="flex items-center justify-between text-[11px] py-1 border-b border-slate-100 last:border-0">
      <span className="text-slate-500">{label}</span>
      <span className={`text-slate-800 ${bold ? 'font-bold' : 'font-medium'}`}>{value}</span>
    </div>
  )
}

/** Logo resmi Kementerian ATR/BPN di kiri atas kop surat (file /logo-bpn.png, satu origin dengan aplikasi). */
function LogoAtrBpn() {
  return (
    <div className="flex items-center gap-3">
      <img src="/logo-bpn.png" alt="Logo Kementerian ATR/BPN" width="46" height="46" className="shrink-0 object-contain" />
      <div className="leading-tight">
        <p className="font-bold text-[13px] text-slate-800 tracking-wide">ATR/BPN</p>
        <p className="text-[9px] text-slate-500">maju dan modern</p>
      </div>
    </div>
  )
}

/** Placeholder kotak QR — laporan ini dibuat otomatis oleh sistem, belum ada tanda tangan digital sungguhan, jadi cukup kotak bermotif ringan sebagai penanda area verifikasi cetak. */
function KotakQrPlaceholder() {
  const sel = []
  for (let i = 0; i < 25; i++) sel.push(i)
  return (
    <div className="w-16 h-16 border border-slate-300 grid grid-cols-5 grid-rows-5 gap-[1px] p-1 bg-white mx-auto">
      {sel.map((i) => (
        <div key={i} className={`${(i * 7) % 5 === 0 || (i * 3) % 4 === 0 ? 'bg-slate-800' : 'bg-white'}`} />
      ))}
    </div>
  )
}

export default function LaporanCetakValidator({ hasil, wmsPropsA, wmsPropsB, rekapJenis, totalLuas, nomorLaporan, analitik }) {
  const sekarang = useMemo(() => new Date(), [])
  const tanggalLaporan = sekarang.toLocaleDateString('id-ID', { day: '2-digit', month: 'long', year: 'numeric' })
  const waktuLaporan = sekarang.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) + ' WIB'

  if (!hasil) return null

  const r = hasil.ringkasan
  const totalKomposisi = r.tumpang_tindih + r.unik_a + r.unik_b + r.terlewat_plugin + r.sehat_keduanya

  const dataDonut = ['tumpang_tindih', 'unik_a', 'unik_b', 'terlewat_plugin', 'sehat_keduanya']
    .map((k) => ({ key: k, label: LABEL_DONUT[k], value: r[k] || 0, warna: WARNA_DONUT[k] }))
    .filter((d) => d.value > 0)

  const dataBarLuas = [
    { nama: 'Luas Plugin', nilai: totalLuas.plugin, isi: '#2563EB' },
    { nama: 'Luas Manual', nilai: totalLuas.manual, isi: '#10B981' },
    { nama: 'Selisih Luas', nilai: Math.abs(totalLuas.selisih), isi: '#8B5CF6' },
  ]

  const totalRekap = rekapJenis.reduce(
    (acc, x) => ({
      totalPlugin: acc.totalPlugin + x.totalPlugin,
      totalManual: acc.totalManual + x.totalManual,
      samaSama: acc.samaSama + x.samaSama,
      hanyaPlugin: acc.hanyaPlugin + x.hanyaPlugin,
      hanyaManual: acc.hanyaManual + x.hanyaManual,
      perbedaanData: acc.perbedaanData + x.perbedaanData,
      selisihLuas: acc.selisihLuas + x.selisihLuas,
    }),
    { totalPlugin: 0, totalManual: 0, samaSama: 0, hanyaPlugin: 0, hanyaManual: 0, perbedaanData: 0, selisihLuas: 0 },
  )

  const statusValidasi = r.persentase_kesesuaian >= 80 ? 'BAIK' : r.persentase_kesesuaian >= 60 ? 'PERLU DITINJAU' : 'RENDAH'
  const warnaStatus = r.persentase_kesesuaian >= 80
    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
    : r.persentase_kesesuaian >= 60
      ? 'bg-amber-50 text-amber-700 border-amber-200'
      : 'bg-red-50 text-red-700 border-red-200'

  return (
    <>
      {/* Trik print: sembunyikan semua elemen lain di halaman, tampilkan HANYA #laporan-cetak-root */}
      <style>{`
        @media print {
          @page { size: A4; margin: 10mm; }
          html, body { height: auto !important; overflow: visible !important; }
          body * { visibility: hidden; }
          #laporan-cetak-root, #laporan-cetak-root * { visibility: visible; }
          /* !important WAJIB di sini -- di layar biasa elemen ini sengaja
             diberi inline style left:-99999px supaya tidak kelihatan (lihat
             prop "style" di bawah). Inline style menang atas aturan CSS
             biasa, jadi tanpa !important posisi offscreen itu IKUT TERBAWA
             ke hasil cetak -- itulah sebabnya PDF sempat tampak kosong
             (kontennya "terbang" jauh di luar area halaman, bukan hilang). */
          #laporan-cetak-root {
            position: absolute !important;
            left: 0 !important;
            top: 0 !important;
            width: 100% !important;
            margin: 0 !important;
            box-shadow: none !important;
          }
          .cetak-avoid-break { break-inside: avoid; }
        }
      `}</style>

      {/* Di layar biasa: dokumen ini tetap dirender (bukan display:none) supaya peta Leaflet
          punya ukuran nyata & tile sempat termuat, tapi diposisikan jauh di luar area terlihat. */}
      <div
        id="laporan-cetak-root"
        style={{ position: 'absolute', left: '-99999px', top: 0, width: '210mm' }}
        className="bg-white text-slate-800 p-6 font-sans"
      >
        {/* Kop laporan */}
        <div className="flex items-start justify-between pb-3 border-b-2 border-slate-800">
          <div className="flex items-start gap-4">
            <LogoAtrBpn />
            <div className="pt-0.5">
              <h1 className="text-lg font-bold tracking-wide text-slate-800 leading-tight">LAPORAN ANALITIK VALIDASI ANOMALI BIDANG</h1>
              <p className="text-[10.5px] text-slate-500 mt-0.5 max-w-md">
                Perbandingan dan validasi anomali bidang tanah antara dua project untuk memastikan kesesuaian data.
              </p>
            </div>
          </div>
          <table className="text-[10.5px] text-right">
            <tbody>
              <tr><td className="text-slate-500 pr-2">Tanggal Laporan</td><td>: {tanggalLaporan}</td></tr>
              <tr><td className="text-slate-500 pr-2">Waktu Laporan</td><td>: {waktuLaporan}</td></tr>
              <tr><td className="text-slate-500 pr-2">Nomor Laporan</td><td>: {nomorLaporan}</td></tr>
              <tr><td className="text-slate-500 pr-2">Wilayah</td><td>: {(hasil.project_a.wilayah || hasil.project_b.wilayah || '-').toUpperCase()}</td></tr>
            </tbody>
          </table>
        </div>

        {/* 1. Informasi perbandingan */}
        <section className="mt-4 cetak-avoid-break">
          <h2 className="text-[12px] font-bold text-slate-800 mb-2">1. INFORMASI PERBANDINGAN</h2>
          <div className="grid grid-cols-[1fr_1fr_190px] gap-3">
            <div>
              <p className="text-[10.5px] font-semibold text-slate-700 mb-1 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-blue-500 inline-block" /> Project Plugin (Checker)
              </p>
              <div className="border border-slate-300 rounded-md px-2.5 py-1.5 text-[11px] font-medium">
                {hasil.project_a.nama} ({hasil.project_a.kode})
              </div>
              <p className="text-[10px] text-slate-500 mt-1">Jumlah Bidang : {formatNumber(hasil.project_a.total_bidang)} bidang</p>
            </div>
            <div>
              <p className="text-[10.5px] font-semibold text-slate-700 mb-1 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block" /> Project Manual (Validator)
              </p>
              <div className="border border-slate-300 rounded-md px-2.5 py-1.5 text-[11px] font-medium">
                {hasil.project_b.nama} ({hasil.project_b.kode})
              </div>
              <p className="text-[10px] text-slate-500 mt-1">Jumlah Bidang : {formatNumber(hasil.project_b.total_bidang)} bidang</p>
            </div>
            <div className={`rounded-md border px-3 py-2 text-[10px] flex items-start gap-1.5 ${hasil.wilayah_sama ? 'bg-emerald-50 border-emerald-200 text-emerald-700' : 'bg-amber-50 border-amber-200 text-amber-700'}`}>
              {hasil.wilayah_sama ? <CheckCircle2 size={13} className="shrink-0 mt-0.5" /> : <AlertTriangle size={13} className="shrink-0 mt-0.5" />}
              <div>
                <p className="font-bold">{hasil.wilayah_sama ? 'Wilayah sama:' : 'Wilayah berbeda:'}</p>
                <p className="font-bold">{(hasil.project_a.wilayah || hasil.project_b.wilayah || '-')}</p>
                <p className="mt-0.5">{hasil.wilayah_sama ? 'Data dibandingkan berdasarkan lokasi yang sama.' : 'Hasil pencocokan tetap berdasarkan NIB.'}</p>
              </div>
            </div>
          </div>
        </section>

        {/* 2. Hasil analitik validasi — mengikuti tampilan "2. Hasil Analitik
            Validasi" di layar (confusion matrix TP/FP/FN/TN, Accuracy/
            Precision/Recall/F1, Kappa/MCC, dan tabel ketepatan per jenis
            anomali) supaya laporan cetak konsisten dengan yang dilihat user
            di dashboard sebelum ekspor. */}
        <section className="mt-4 cetak-avoid-break">
          <h2 className="text-[12px] font-bold text-slate-800 mb-2">2. HASIL ANALITIK VALIDASI</h2>
          {!analitik ? (
            <p className="text-[10.5px] text-slate-400 border border-dashed border-slate-200 rounded-md px-3 py-4 text-center">
              Data analitik (confusion matrix) tidak tersedia saat laporan ini dibuat.
            </p>
          ) : (
            <>
              <div className="grid grid-cols-4 gap-2 mb-2">
                {kartuMetrikCetak('TP (Sama-sama)', formatNumber(analitik.keseluruhan.tp), 'emerald')}
                {kartuMetrikCetak('FP (Hanya Plugin)', formatNumber(analitik.keseluruhan.fp), 'amber')}
                {kartuMetrikCetak('FN (Manual & Perbedaan Data)', formatNumber(analitik.keseluruhan.fn), 'red')}
                {kartuMetrikCetak('TN (Non-Anomali)', formatNumber(analitik.keseluruhan.tn), 'blue')}
              </div>

              <div className="grid grid-cols-6 gap-2 mb-3 text-center">
                <div className="border border-slate-200 rounded-md py-1.5">
                  <p className="text-[9px] text-slate-400 uppercase tracking-wide">Accuracy</p>
                  <p className="text-[12px] font-bold text-slate-800">{formatPercent(analitik.keseluruhan.akurasi * 100, 1)}</p>
                </div>
                <div className="border border-slate-200 rounded-md py-1.5">
                  <p className="text-[9px] text-slate-400 uppercase tracking-wide">Precision</p>
                  <p className="text-[12px] font-bold text-slate-800">{formatPercent(analitik.keseluruhan.presisi * 100, 1)}</p>
                </div>
                <div className="border border-slate-200 rounded-md py-1.5">
                  <p className="text-[9px] text-slate-400 uppercase tracking-wide">Recall</p>
                  <p className="text-[12px] font-bold text-slate-800">{formatPercent(analitik.keseluruhan.recall * 100, 1)}</p>
                </div>
                <div className="border border-slate-200 rounded-md py-1.5">
                  <p className="text-[9px] text-slate-400 uppercase tracking-wide">F1-Score</p>
                  <p className="text-[12px] font-bold text-slate-800">{formatPercent(analitik.keseluruhan.f1 * 100, 1)}</p>
                </div>
                <div className="border border-slate-200 rounded-md py-1.5">
                  <p className="text-[9px] text-slate-400 uppercase tracking-wide">Cohen's Kappa</p>
                  <p className="text-[12px] font-bold text-emerald-600">{formatPercent(analitik.keseluruhan.kappa * 100, 1)}</p>
                </div>
                <div className="border border-slate-200 rounded-md py-1.5">
                  <p className="text-[9px] text-slate-400 uppercase tracking-wide">MCC</p>
                  <p className="text-[12px] font-bold text-slate-800">{formatPercent(analitik.keseluruhan.mcc * 100, 1)}</p>
                </div>
              </div>

              <div className="border border-slate-200 rounded-md overflow-hidden">
                <div className="px-2.5 py-1.5 text-[10.5px] font-semibold border-b border-slate-100 bg-slate-50">
                  Ketepatan per Jenis Anomali ({analitik.perJenis.length} Confusion Matrix Independen)
                </div>
                <table className="w-full text-[9.5px]">
                  <thead>
                    <tr className="bg-slate-50 text-slate-500 text-left">
                      <th className="px-2 py-1.5 font-semibold">Jenis Anomali</th>
                      <th className="px-2 py-1.5 font-semibold text-right">TP</th>
                      <th className="px-2 py-1.5 font-semibold text-right">FP</th>
                      <th className="px-2 py-1.5 font-semibold text-right">FN</th>
                      <th className="px-2 py-1.5 font-semibold text-right">TN</th>
                      <th className="px-2 py-1.5 font-semibold text-right">Precision</th>
                      <th className="px-2 py-1.5 font-semibold text-right">Recall</th>
                      <th className="px-2 py-1.5 font-semibold text-right">F1-Score</th>
                      <th className="px-2 py-1.5 font-semibold text-right">Kappa</th>
                    </tr>
                  </thead>
                  <tbody>
                    {analitik.perJenis.length === 0 && (
                      <tr><td colSpan={9} className="text-center text-slate-400 py-3">Belum ada data jenis anomali untuk dianalisis.</td></tr>
                    )}
                    {analitik.perJenis.map((x) => (
                      <tr key={x.kode} className="border-t border-slate-100">
                        <td className="px-2 py-1.5 flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full shrink-0 inline-block" style={{ backgroundColor: x.warna }} />
                          {x.label}
                        </td>
                        <td className="px-2 py-1.5 text-right text-emerald-600 font-medium">{formatNumber(x.tp)}</td>
                        <td className="px-2 py-1.5 text-right text-amber-600 font-medium">{formatNumber(x.fp)}</td>
                        <td className="px-2 py-1.5 text-right text-red-600 font-medium">{formatNumber(x.fn)}</td>
                        <td className="px-2 py-1.5 text-right text-slate-500">{formatNumber(x.tn)}</td>
                        <td className="px-2 py-1.5 text-right">{formatPercent(x.presisi * 100, 1)}</td>
                        <td className="px-2 py-1.5 text-right">{formatPercent(x.recall * 100, 1)}</td>
                        <td className="px-2 py-1.5 text-right">{formatPercent(x.f1 * 100, 1)}</td>
                        <td className="px-2 py-1.5 text-right">{x.kappa.toFixed(3).replace('.', ',')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>

        {/* 3. Perbandingan visual peta */}
        <section className="mt-4 cetak-avoid-break">
          <h2 className="text-[12px] font-bold text-slate-800 mb-2">3. PERBANDINGAN VISUAL PETA</h2>
          <div className="grid grid-cols-[1fr_1fr_220px] gap-3">
            <div className="border border-slate-200 rounded-md overflow-hidden">
              <div className="px-2.5 py-1.5 text-[10.5px] font-semibold border-b border-slate-100 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-blue-500 inline-block" /> Project Plugin — {hasil.project_a.nama}
              </div>
              <div style={{ height: 190 }}>
                <MapContainer
                  center={hasil.peta.titik_a[0] ? [hasil.peta.titik_a[0].lat, hasil.peta.titik_a[0].lng] : [-6.9, 107.55]}
                  zoom={14}
                  zoomControl={false}
                  dragging={false}
                  scrollWheelZoom={false}
                  attributionControl={false}
                  style={{ height: '100%', width: '100%' }}
                >
                  <TileLayer url="/tiles/osm/{z}/{x}/{y}" />
                  {wmsPropsA && <WMSTileLayer {...wmsPropsA} />}
                  <ScaleControl position="bottomleft" />
                </MapContainer>
              </div>
            </div>
            <div className="border border-slate-200 rounded-md overflow-hidden">
              <div className="px-2.5 py-1.5 text-[10.5px] font-semibold border-b border-slate-100 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block" /> Project Manual — {hasil.project_b.nama}
              </div>
              <div style={{ height: 190 }}>
                <MapContainer
                  center={hasil.peta.titik_b[0] ? [hasil.peta.titik_b[0].lat, hasil.peta.titik_b[0].lng] : [-6.9, 107.55]}
                  zoom={14}
                  zoomControl={false}
                  dragging={false}
                  scrollWheelZoom={false}
                  attributionControl={false}
                  style={{ height: '100%', width: '100%' }}
                >
                  <TileLayer url="/tiles/osm/{z}/{x}/{y}" />
                  {wmsPropsB && <WMSTileLayer {...wmsPropsB} />}
                  <ScaleControl position="bottomleft" />
                </MapContainer>
              </div>
            </div>
            <div className="border border-slate-200 rounded-md p-2.5">
              <p className="text-[10.5px] font-bold mb-1.5">Ringkasan Perbandingan</p>
              {baris('Total Anomali Plugin', formatNumber(r.total_anomali_a))}
              {baris('Total Anomali Visual', formatNumber(r.total_anomali_b))}
              {baris('Sama-sama Anomali', formatNumber(r.tumpang_tindih))}
              {baris('Hanya Terdeteksi Plugin', formatNumber(r.unik_a))}
              {baris('Hanya Terdeteksi Visual', formatNumber(r.unik_b))}
              {baris('Perbedaan Data', formatNumber(r.terlewat_plugin))}
              {baris('Non-Anomali di Keduanya', formatNumber(r.sehat_keduanya))}
              <div className="mt-2">
                <div className="flex items-center justify-between text-[10px] mb-0.5">
                  <span className="text-slate-500">Persentase Kesesuaian</span>
                  <span className="font-bold text-amber-600">{formatPercent(r.persentase_kesesuaian)}</span>
                </div>
                <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                  <div className="h-full bg-amber-500 rounded-full" style={{ width: `${Math.min(100, r.persentase_kesesuaian)}%` }} />
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 3. Perbandingan detail anomali */}
        <section className="mt-4 cetak-avoid-break">
          <h2 className="text-[12px] font-bold text-slate-800 mb-2">4. PERBANDINGAN DETAIL ANOMALI</h2>
          <div className="grid grid-cols-[1fr_1.3fr] gap-3">
            <div className="border border-slate-200 rounded-md p-2.5">
              <p className="text-[10.5px] font-bold mb-1">Komposisi Anomali</p>
              <div className="flex items-center gap-3">
                <div style={{ width: 120, height: 120 }}>
                  <ResponsiveContainer>
                    <PieChart>
                      <Pie data={dataDonut} dataKey="value" nameKey="label" innerRadius={32} outerRadius={54} paddingAngle={1} isAnimationActive={false}>
                        {dataDonut.map((d) => <Cell key={d.key} fill={d.warna} />)}
                      </Pie>
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="text-[10px] space-y-1">
                  <p className="font-bold text-slate-800 text-[11px] mb-1">Total {formatNumber(totalKomposisi)}</p>
                  {dataDonut.map((d) => (
                    <div key={d.key} className="flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full inline-block" style={{ backgroundColor: d.warna }} />
                      <span>{d.label} ({formatNumber(d.value)})</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="border border-slate-200 rounded-md p-2.5">
              <p className="text-[10.5px] font-bold mb-1">Perbandingan Luas Anomali (m²)</p>
              <div style={{ height: 150 }}>
                <ResponsiveContainer>
                  <BarChart data={dataBarLuas} margin={{ top: 16, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#F1F5F9" />
                    <XAxis dataKey="nama" tick={{ fontSize: 9 }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 9 }} axisLine={false} tickLine={false} />
                    <Bar dataKey="nilai" radius={[3, 3, 0, 0]} isAnimationActive={false}>
                      <LabelList dataKey="nilai" position="top" formatter={(v) => formatNumber(Math.round(v))} style={{ fontSize: 9, fill: '#334155' }} />
                      {dataBarLuas.map((d, i) => <Cell key={i} fill={d.isi} />)}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Tabel rekap per jenis anomali */}
          <div className="mt-3 border border-slate-200 rounded-md overflow-hidden">
            <table className="w-full text-[9.5px]">
              <thead>
                <tr className="bg-slate-50 text-slate-500 text-left">
                  <th className="px-2 py-1.5 font-semibold">Jenis Anomali</th>
                  <th className="px-2 py-1.5 font-semibold text-right">Total Plugin</th>
                  <th className="px-2 py-1.5 font-semibold text-right">Total Manual</th>
                  <th className="px-2 py-1.5 font-semibold text-right">Sama-sama</th>
                  <th className="px-2 py-1.5 font-semibold text-right">Hanya Plugin</th>
                  <th className="px-2 py-1.5 font-semibold text-right">Hanya Manual</th>
                  <th className="px-2 py-1.5 font-semibold text-right">Perbedaan Data</th>
                  <th className="px-2 py-1.5 font-semibold text-right">Selisih Luas (m²)</th>
                </tr>
              </thead>
              <tbody>
                {rekapJenis.length === 0 && (
                  <tr><td colSpan={8} className="text-center text-slate-400 py-3">Tidak ada data anomali untuk direkap.</td></tr>
                )}
                {rekapJenis.map((x) => (
                  <tr key={x.kode} className="border-t border-slate-100">
                    <td className="px-2 py-1.5">{x.label}</td>
                    <td className="px-2 py-1.5 text-right">{formatNumber(x.totalPlugin)}</td>
                    <td className="px-2 py-1.5 text-right">{formatNumber(x.totalManual)}</td>
                    <td className="px-2 py-1.5 text-right">{formatNumber(x.samaSama)}</td>
                    <td className="px-2 py-1.5 text-right">{formatNumber(x.hanyaPlugin)}</td>
                    <td className="px-2 py-1.5 text-right">{formatNumber(x.hanyaManual)}</td>
                    <td className="px-2 py-1.5 text-right">{formatNumber(x.perbedaanData)}</td>
                    <td className="px-2 py-1.5 text-right">{formatArea(x.selisihLuas)}</td>
                  </tr>
                ))}
                {rekapJenis.length > 0 && (
                  <tr className="border-t border-slate-200 bg-slate-50 font-bold">
                    <td className="px-2 py-1.5">TOTAL</td>
                    <td className="px-2 py-1.5 text-right">{formatNumber(totalRekap.totalPlugin)}</td>
                    <td className="px-2 py-1.5 text-right">{formatNumber(totalRekap.totalManual)}</td>
                    <td className="px-2 py-1.5 text-right">{formatNumber(totalRekap.samaSama)}</td>
                    <td className="px-2 py-1.5 text-right">{formatNumber(totalRekap.hanyaPlugin)}</td>
                    <td className="px-2 py-1.5 text-right">{formatNumber(totalRekap.hanyaManual)}</td>
                    <td className="px-2 py-1.5 text-right">{formatNumber(totalRekap.perbedaanData)}</td>
                    <td className="px-2 py-1.5 text-right">{formatArea(totalRekap.selisihLuas)}</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* 4. Kesimpulan & rekomendasi */}
        <section className="mt-4 grid grid-cols-[1fr_1fr] gap-3 cetak-avoid-break">
          <div>
            <h2 className="text-[12px] font-bold text-slate-800 mb-2">5. KESIMPULAN</h2>
            <p className="text-[10.5px] text-slate-600 leading-relaxed mb-2">
              Hasil validasi menunjukkan tingkat kesesuaian data anomali antara Project Plugin
              dan Project Manual sebesar <b>{formatPercent(r.persentase_kesesuaian)}</b>.
              {r.terlewat_plugin + r.unik_a + r.unik_b > 0 && (
                <> Terdapat {formatNumber(r.terlewat_plugin + r.unik_a + r.unik_b)} bidang dengan perbedaan data yang perlu ditinjau lebih lanjut untuk memastikan konsistensi dan akurasi data anomali bidang tanah.</>
              )}
            </p>
            <div className="border border-amber-200 bg-amber-50 rounded-md px-3 py-2.5 flex items-center justify-between gap-3">
              <div>
                <p className="text-xl font-bold text-slate-800">{formatPercent(r.persentase_kesesuaian)}</p>
                <p className="text-[10px] text-slate-500">Tingkat Kesesuaian</p>
              </div>
              <div className="text-right">
                <p className="text-[10px] text-slate-500 mb-1">Status Validasi</p>
                <span className={`inline-flex px-2.5 py-1 rounded-md text-[10.5px] font-bold border ${warnaStatus}`}>{statusValidasi}</span>
              </div>
            </div>
          </div>
          <div>
            <h2 className="text-[12px] font-bold text-slate-800 mb-2">REKOMENDASI</h2>
            <ul className="space-y-1.5 text-[10.5px] text-slate-600">
              {r.terlewat_plugin > 0 && (
                <li className="flex items-start gap-1.5"><CheckCircle2 size={12} className="text-emerald-600 shrink-0 mt-0.5" /> Tinjau {formatNumber(r.terlewat_plugin)} data perbedaan untuk verifikasi lapangan atau klarifikasi data.</li>
              )}
              {r.unik_a > 0 && (
                <li className="flex items-start gap-1.5"><CheckCircle2 size={12} className="text-emerald-600 shrink-0 mt-0.5" /> Validasi manual pada data yang hanya terdeteksi Plugin ({formatNumber(r.unik_a)} bidang).</li>
              )}
              {r.unik_b > 0 && (
                <li className="flex items-start gap-1.5"><CheckCircle2 size={12} className="text-emerald-600 shrink-0 mt-0.5" /> Validasi manual pada data yang hanya terdeteksi Visual ({formatNumber(r.unik_b)} bidang).</li>
              )}
              <li className="flex items-start gap-1.5"><CheckCircle2 size={12} className="text-emerald-600 shrink-0 mt-0.5" /> Perbarui data secara berkala untuk menjaga akurasi dan konsistensi.</li>
            </ul>
          </div>
        </section>

        {/* Tanda tangan */}
        <section className="mt-6 grid grid-cols-3 gap-4 text-center text-[10.5px] cetak-avoid-break">
          <div>
            <p className="text-slate-600">Mengetahui,</p>
            <p className="text-slate-600">Kepala Kantor Pertanahan</p>
            <p className="text-slate-600 mb-10">{(hasil.project_a.wilayah || hasil.project_b.wilayah || '-')}</p>
            <p className="border-t border-slate-400 pt-1 mx-4">(_____________________)</p>
            <p className="text-slate-500">NIP. _____________________</p>
          </div>
          <div>
            <p className="text-slate-600 mb-1">Validator,</p>
            <KotakQrPlaceholder />
            <p className="border-t border-slate-400 pt-1 mx-4 mt-1">(_____________________)</p>
            <p className="text-slate-500">NIP. _____________________</p>
          </div>
          <div>
            <p className="text-slate-600 mb-1">Checker,</p>
            <KotakQrPlaceholder />
            <p className="border-t border-slate-400 pt-1 mx-4 mt-1">(_____________________)</p>
            <p className="text-slate-500">NIP. _____________________</p>
          </div>
        </section>

        <footer className="mt-5 pt-2 border-t border-slate-200 text-[8.5px] text-slate-400 flex items-center justify-between">
          <div>
            <p>Catatan:</p>
            <p>1. Laporan ini dihasilkan secara otomatis oleh sistem Validator Anomali Bidang ATR/BPN.</p>
            <p>2. Data dan hasil analitik bersifat informatif dan memerlukan verifikasi lebih lanjut.</p>
          </div>
          <p>Halaman 1 dari 1</p>
        </footer>
      </div>
    </>
  )
}
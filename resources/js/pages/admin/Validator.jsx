import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { MapPin, ClipboardCheck, FileSpreadsheet, GitCompareArrows, ChevronRight } from 'lucide-react'
import IndikatorLangkah from '../../components/IndikatorLangkah.jsx'
import { PENILAIAN_PATH } from '../../modules/penilaian/index.js'

// Metode validasi di menu "Validasi". Pengecekan Akurasi Data (Checker vs Validator, shapefile vs shapefile)
// sudah dipindah ke menu sendiri: /admin/akurasi-data (pages/admin/AkurasiData.jsx).
// `tersedia: false` = baru kartu ("Segera Hadir"): bisa dipilih tapi belum bisa dilanjutkan.
const METODE_VALIDASI = [
  {
    key: 'survei_lapangan',
    Icon: MapPin,
    iconClass: 'bg-emerald-50 text-emerald-600',
    judul: 'Hasil Survei Lapangan',
    deskripsi: 'Validator (penilai) memverifikasi anomali posisi (Shift, Di Luar ADM) di lapangan dengan titik batas GNSS, pada titik-titik sampel.',
    poin: [
      'Titik batas GNSS (TM-3) dan vektor pergeseran dihitung server',
      'Bidang kontrol tersamar untuk mengukur false negative',
      'Precision (Wilson CI), RMSE/CE95, dan letak terhadap batas ADM',
    ],
    tersedia: true,
  },
  {
    // Halaman sendiri di modules/penilaian (route /admin/validator/penilaian-kantah).
    key: 'penilaian_kantah',
    Icon: ClipboardCheck,
    iconClass: 'bg-indigo-50 text-indigo-600',
    judul: 'Penilaian Ahli Kantah',
    deskripsi: 'Ahli Kantah menilai sampel klaim anomali secara buta pada ortofoto, tanpa melihat skor model atau keputusan penilai lain.',
    poin: [
      'Sampel stratified per Kantah × jenis anomali',
      'Penilaian ganda oleh dua penilai berbeda dan kontrol tersamar',
      'Precision (Wilson CI), kappa antar-penilai, dan false negative kontrol',
    ],
    tersedia: true,
  },
  {
    // Halaman sendiri: /admin/validator/arcgis-postgis (pages/admin/ValidasiArcgisPostgis.jsx).
    key: 'arcgis_postgis',
    Icon: FileSpreadsheet,
    iconClass: 'bg-amber-50 text-amber-600',
    judul: 'Validasi dengan hasil ArcGIS',
    deskripsi: 'Unggah shapefile hasil ArcGIS, lalu cocokkan dengan deteksi anomali sistem. ArcGIS dipakai sebagai acuan.',
    poin: [
      'Per jenis anomali (7 jenis)',
      'Populasi atau sampel (Cochran)',
      'Keduanya anomali, hanya sistem, hanya ArcGIS',
      'Presisi, recall, dan F1',
    ],
    tersedia: true,
  },
  {
    // Halaman sendiri: /admin/perbandingan (pages/admin/Perbandingan.jsx)
    key: 'perbandingan_cleansing',
    Icon: GitCompareArrows,
    iconClass: 'bg-sky-50 text-sky-600',
    judul: 'Analisis Perbandingan Cleansing',
    deskripsi: 'Bandingkan data anomali sebelum cleansing dengan data sesudah cleansing: apa yang diperbaiki, masih ada, hilang, atau baru muncul.',
    poin: [
      'Anomali per jenis: diperbaiki, masih anomali, baru muncul',
      'Peta mode geser atau berdampingan',
      'Daftar bidang dan riwayat perbandingan',
    ],
    tersedia: true,
  },
]

/** Pilih salah satu metode validasi, lalu "Lanjut" membuka halaman metode tersebut. */
export default function Validator() {
  const navigate = useNavigate()
  const [pilihan, setPilihan] = useState(METODE_VALIDASI[0].key)
  const dipilihMetode = METODE_VALIDASI.find((m) => m.key === pilihan)

  const lanjut = () => {
    if (!dipilihMetode?.tersedia) return
    if (pilihan === 'penilaian_kantah') navigate(PENILAIAN_PATH.kantah)
    else if (pilihan === 'survei_lapangan') navigate(PENILAIAN_PATH.lapangan)
    else if (pilihan === 'arcgis_postgis') navigate('/admin/validator/arcgis-postgis')
    else if (pilihan === 'perbandingan_cleansing') navigate('/admin/perbandingan')
  }

  return (
    <main className="flex-1 p-4 sm:p-6 space-y-4">
      <div>
        <p className="text-xs font-semibold text-blue-600 uppercase tracking-wide">Validasi</p>
        <h1 className="font-bold text-slate-800 text-2xl mt-0.5">Mulai Validasi Baru</h1>
      </div>

      <IndikatorLangkah langkahAktif={1} />

      <div className="card p-4 sm:p-5 space-y-4">
        <div>
          <h2 className="font-semibold text-slate-800 text-sm">Pilih metode validasi</h2>
          <p className="text-xs text-slate-500 mt-0.5">Setiap metode diproses dan disajikan secara terpisah — tidak digabung ke satu matriks.</p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-4 gap-4">
          {METODE_VALIDASI.map((m) => {
            const dipilih = pilihan === m.key
            return (
              <button
                key={m.key}
                type="button"
                onClick={() => setPilihan(m.key)}
                className={`text-left rounded-xl border p-4 sm:p-5 flex flex-col gap-3 transition-colors ${
                  dipilih ? 'border-blue-500 ring-2 ring-blue-500/20 bg-blue-50/30' : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className={`w-9 h-9 rounded-lg flex items-center justify-center ${m.iconClass}`}>
                    <m.Icon size={18} />
                  </span>
                  {!m.tersedia && (
                    <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-amber-50 text-amber-600 shrink-0">Segera Hadir</span>
                  )}
                </div>
                <div>
                  <h3 className="font-semibold text-slate-800 text-sm">{m.judul}</h3>
                  <p className="text-xs text-slate-500 mt-1">{m.deskripsi}</p>
                </div>
                <ul className="space-y-1">
                  {m.poin.map((p, i) => (
                    <li key={i} className="flex items-start gap-1.5 text-xs text-slate-600">
                      <span className="w-1 h-1 rounded-full bg-slate-400 mt-1.5 shrink-0" />
                      {p}
                    </li>
                  ))}
                </ul>
                <p className={`text-xs font-medium mt-auto pt-1 ${dipilih ? 'text-blue-600' : 'text-slate-400'}`}>
                  {dipilih ? '✓ Metode ini dipilih' : 'Pilih metode ini'}
                </p>
              </button>
            )
          })}
        </div>

        <div className="flex items-center justify-end gap-3 pt-1">
          {!dipilihMetode?.tersedia && (
            <p className="text-xs text-amber-600">Metode ini sedang dalam pengembangan.</p>
          )}
          <button
            onClick={lanjut}
            disabled={!dipilihMetode?.tersedia}
            className="flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 disabled:cursor-not-allowed text-white text-sm font-semibold rounded-lg px-5 py-2.5"
          >
            Lanjut <ChevronRight size={15} />
          </button>
        </div>
      </div>
    </main>
  )
}

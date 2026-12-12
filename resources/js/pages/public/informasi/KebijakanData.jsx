import { ShieldCheck } from 'lucide-react'

const POLICIES = [
  { title: 'Enkripsi Data', desc: 'Seluruh data bidang tanah dan hasil deteksi anomali disimpan dan ditransmisikan menggunakan enkripsi sesuai standar keamanan pemerintah.' },
  { title: 'Akses Terbatas', desc: 'Data operasional (NIB, pemilik, geometri detail) hanya dapat diakses oleh petugas dan operator kantor pertanahan yang berwenang melalui dashboard yang memerlukan autentikasi.' },
  { title: 'Data Publik Bersifat Ilustratif', desc: 'Informasi yang ditampilkan pada peta dan ringkasan publik merupakan data agregat/ilustratif untuk transparansi, bukan data pribadi pemilik bidang tanah.' },
  { title: 'Audit & Jejak Aktivitas', desc: 'Setiap perubahan data (verifikasi, perbaikan geometri) tercatat dengan jejak audit (siapa, kapan, perubahan apa) untuk akuntabilitas.' },
  { title: 'Kepatuhan Regulasi', desc: 'Pengelolaan data pertanahan mengikuti ketentuan perundang-undangan yang berlaku, termasuk peraturan perlindungan data pribadi.' },
]

export default function KebijakanData() {
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-12">
      <div className="w-14 h-14 rounded-2xl bg-emerald-100 text-emerald-600 flex items-center justify-center mb-4">
        <ShieldCheck size={26} />
      </div>
      <h1 className="text-2xl font-extrabold text-slate-900 mb-2">Kebijakan Data</h1>
      <p className="text-sm text-slate-500 mb-8 leading-relaxed">
        Kami berkomitmen menjaga keamanan, akurasi, dan penggunaan data bidang tanah secara
        bertanggung jawab dalam sistem deteksi anomali ini.
      </p>

      <div className="space-y-4">
        {POLICIES.map((p) => (
          <div key={p.title} className="card p-4">
            <h3 className="font-semibold text-slate-800 text-sm">{p.title}</h3>
            <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">{p.desc}</p>
          </div>
        ))}
      </div>
    </div>
  )
}

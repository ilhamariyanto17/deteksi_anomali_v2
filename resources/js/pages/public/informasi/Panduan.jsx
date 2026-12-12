const STEPS = [
  { title: 'Jelajahi Peta Anomali', desc: 'Buka menu "Peta Anomali" untuk melihat sebaran kantor BPN dan indikasi anomali per wilayah tanpa perlu masuk akun.' },
  { title: 'Pelajari Kategori Anomali', desc: 'Kunjungi menu "Deteksi Anomali" untuk memahami 7 kategori anomali dan bagaimana sistem mendeteksinya.' },
  { title: 'Masuk sebagai Petugas', desc: 'Gunakan tombol "Masuk" di pojok kanan atas untuk mengakses dashboard lengkap (khusus petugas/operator terdaftar).' },
  { title: 'Verifikasi & Perbaiki Data', desc: 'Di dashboard, gunakan menu Pemeriksaan untuk memvalidasi temuan, dan Perbaikan untuk menyunting geometri bidang.' },
  { title: 'Pantau & Laporkan', desc: 'Gunakan menu Monitoring untuk memantau progres, dan Laporan untuk mengunduh rekap sesuai kebutuhan.' },
]

export default function Panduan() {
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-12">
      <h1 className="text-2xl font-extrabold text-slate-900 mb-2">Panduan Penggunaan</h1>
      <p className="text-sm text-slate-500 mb-8">Langkah-langkah menggunakan sistem GeoDashboard Anomali Bidang Tanah.</p>

      <ol className="space-y-5">
        {STEPS.map((s, i) => (
          <li key={s.title} className="flex gap-4">
            <span className="w-8 h-8 rounded-full bg-blue-600 text-white text-sm font-bold flex items-center justify-center shrink-0">{i + 1}</span>
            <div>
              <h3 className="font-semibold text-slate-800 text-sm">{s.title}</h3>
              <p className="text-xs text-slate-500 mt-1 leading-relaxed">{s.desc}</p>
            </div>
          </li>
        ))}
      </ol>
    </div>
  )
}

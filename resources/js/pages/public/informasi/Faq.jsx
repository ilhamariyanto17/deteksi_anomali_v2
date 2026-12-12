import { useState } from 'react'
import { ChevronDown } from 'lucide-react'

const FAQS = [
  { q: 'Apa itu anomali bidang tanah?', a: 'Anomali bidang tanah adalah indikasi ketidaksesuaian pada data bidang tanah, misalnya tumpang tindih antar bidang, pergeseran posisi, atau perbedaan luas antara Surat Ukur dan hasil pengukuran geometri terkini.' },
  { q: 'Apakah data pada peta publik ini data asli?', a: 'Data yang ditampilkan pada peta publik merupakan data sampel/ilustratif untuk kebutuhan demonstrasi. Data operasional sesungguhnya hanya dapat diakses oleh petugas terdaftar melalui dashboard.' },
  { q: 'Siapa yang bisa masuk ke dashboard petugas?', a: 'Dashboard petugas hanya dapat diakses oleh operator dan petugas kantor pertanahan yang telah terdaftar dan memiliki akun resmi.' },
  { q: 'Bagaimana cara melaporkan anomali yang saya temukan sendiri?', a: 'Silakan hubungi kantor pertanahan setempat, atau gunakan layanan pengaduan resmi Kementerian ATR/BPN melalui halaman Kontak.' },
  { q: 'Apakah sistem ini menggantikan proses pengukuran ulang oleh petugas?', a: 'Tidak. Sistem ini membantu memprioritaskan bidang yang perlu diverifikasi, namun keputusan akhir tetap melalui proses pemeriksaan dan/atau survei lapangan oleh petugas.' },
]

export default function Faq() {
  const [open, setOpen] = useState(0)

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-12">
      <h1 className="text-2xl font-extrabold text-slate-900 mb-2">Pertanyaan yang Sering Diajukan</h1>
      <p className="text-sm text-slate-500 mb-8">Temukan jawaban atas pertanyaan umum seputar sistem deteksi anomali bidang tanah.</p>

      <div className="space-y-2">
        {FAQS.map((f, i) => (
          <div key={f.q} className="card overflow-hidden">
            <button
              onClick={() => setOpen(open === i ? -1 : i)}
              className="w-full flex items-center justify-between gap-3 px-4 py-3.5 text-left text-sm font-medium text-slate-800"
            >
              {f.q}
              <ChevronDown size={16} className={`shrink-0 transition-transform ${open === i ? 'rotate-180' : ''}`} />
            </button>
            {open === i && <p className="px-4 pb-4 text-xs text-slate-500 leading-relaxed">{f.a}</p>}
          </div>
        ))}
      </div>
    </div>
  )
}

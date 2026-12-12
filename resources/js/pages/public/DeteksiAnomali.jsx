import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Cpu, ArrowRight, CheckCircle2 } from 'lucide-react'
import { apiGet } from '../../api/client.js'
import { formatPercent } from '../../utils/format.js'

const STEPS = [
  { title: 'Pengumpulan Data', desc: 'Data bidang tanah (Surat Ukur, geometri, citra ortho) dikumpulkan dari basis data pertanahan.' },
  { title: 'Analisis Otomatis (AI)', desc: 'Algoritma memeriksa tumpang tindih, posisi, luas, dan pola geometri setiap bidang.' },
  { title: 'Klasifikasi Anomali', desc: 'Temuan dikelompokkan ke dalam 7 kategori anomali beserta tingkat keparahannya.' },
  { title: 'Validasi Petugas', desc: 'Operator memverifikasi temuan dan menetapkan tindak lanjut (perbaikan/survey lapangan).' },
]

export default function DeteksiAnomali() {
  const navigate = useNavigate()
  const [jenisList, setJenisList] = useState([])

  useEffect(() => {
    apiGet('/pengaturan/jenis-anomali').then(setJenisList)
  }, [])

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12 space-y-14">
      <section className="text-center max-w-2xl mx-auto">
        <div className="w-14 h-14 rounded-2xl bg-blue-100 text-blue-600 flex items-center justify-center mx-auto mb-4">
          <Cpu size={26} />
        </div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900">Bagaimana Deteksi Anomali Bekerja</h1>
        <p className="text-sm text-slate-500 mt-3 leading-relaxed">
          Sistem ini menggunakan kombinasi analisis spasial dan model AI untuk menemukan
          ketidaksesuaian pada data bidang tanah secara otomatis, cepat, dan konsisten di seluruh Indonesia.
        </p>
      </section>

      <section className="grid grid-cols-1 md:grid-cols-4 gap-4">
        {STEPS.map((s, i) => (
          <div key={s.title} className="card p-5 relative">
            <span className="absolute -top-3 -left-3 w-7 h-7 rounded-full bg-navy-900 text-white text-xs font-bold flex items-center justify-center">{i + 1}</span>
            <h3 className="font-semibold text-slate-800 text-sm mt-2">{s.title}</h3>
            <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">{s.desc}</p>
          </div>
        ))}
      </section>

      <section>
        <h2 className="text-lg font-bold text-slate-900 mb-1">7 Kategori Anomali yang Terdeteksi</h2>
        <p className="text-xs text-slate-500 mb-5">Setiap bidang anomali diklasifikasikan ke salah satu (atau lebih) kategori berikut, lengkap dengan bobot prioritas penanganan.</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {jenisList.map((j) => (
            <div key={j.kode} className="card p-4">
              <div className="flex items-center gap-2 mb-1.5">
                <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: j.warna }} />
                <h3 className="font-semibold text-slate-800 text-sm">{j.nama}</h3>
              </div>
              <p className="text-xs text-slate-500 leading-relaxed">{j.deskripsi}</p>
              <p className="text-[11px] text-slate-400 mt-2">Persentase temuan: {formatPercent(j.persentase, 2)}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="bg-navy-900 rounded-2xl p-8 sm:p-10 text-center">
        <h2 className="text-white text-xl font-bold">Ingin melihat hasil deteksi secara langsung?</h2>
        <p className="text-slate-300 text-sm mt-2 max-w-lg mx-auto">
          Jelajahi peta sebaran anomali di seluruh kantor BPN, atau masuk sebagai petugas untuk mengakses dashboard lengkap.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3 mt-6">
          <button onClick={() => navigate('/peta-anomali')} className="flex items-center gap-2 bg-amber-500 hover:bg-amber-600 text-navy-900 font-semibold text-sm px-5 py-2.5 rounded-lg">
            Lihat Peta Anomali <ArrowRight size={16} />
          </button>
          <button onClick={() => navigate('/login')} className="flex items-center gap-2 bg-white/10 hover:bg-white/20 text-white font-semibold text-sm px-5 py-2.5 rounded-lg">
            <CheckCircle2 size={16} /> Masuk sebagai Petugas
          </button>
        </div>
      </section>
    </div>
  )
}

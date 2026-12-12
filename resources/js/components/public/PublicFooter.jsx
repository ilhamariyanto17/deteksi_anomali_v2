import { Link } from 'react-router-dom'
import { MapPin, Mail, Phone } from 'lucide-react'

export default function PublicFooter() {
  return (
    <footer className="bg-navy-900 text-slate-300 mt-16">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
        <div>
          <div className="flex items-center gap-2 mb-3">
            <img src="/logo-bpn.png" alt="Logo Kementerian ATR/BPN" className="w-9 h-9 rounded-full bg-white p-0.5 object-contain" />
            <span className="font-bold text-white text-sm">Kementerian ATR/BPN</span>
          </div>
          <p className="text-xs leading-relaxed text-slate-400">
            Sistem deteksi anomali bidang tanah untuk mendukung tata kelola pertanahan yang transparan, akurat, dan terpercaya.
          </p>
        </div>

        <div>
          <h4 className="text-white font-semibold text-sm mb-3">Navigasi</h4>
          <ul className="space-y-2 text-xs">
            <li><Link to="/" className="hover:text-white">Beranda</Link></li>
            {/* <li><Link to="/deteksi-anomali" className="hover:text-white">Deteksi Anomali</Link></li> */}
            {/* <li><Link to="/peta-anomali" className="hover:text-white">Peta Anomali</Link></li> */}
            <li><Link to="/laporan" className="hover:text-white">Laporan</Link></li>
          </ul>
        </div>

        <div>
          <h4 className="text-white font-semibold text-sm mb-3">Informasi</h4>
          <ul className="space-y-2 text-xs">
            <li><Link to="/informasi/tentang" className="hover:text-white">Tentang Kami</Link></li>
            <li><Link to="/informasi/panduan" className="hover:text-white">Panduan Penggunaan</Link></li>
            <li><Link to="/informasi/faq" className="hover:text-white">FAQ</Link></li>
            <li><Link to="/informasi/kontak" className="hover:text-white">Kontak</Link></li>
          </ul>
        </div>

        <div>
          <h4 className="text-white font-semibold text-sm mb-3">Kontak</h4>
          <ul className="space-y-2.5 text-xs text-slate-400">
            <li className="flex gap-2"><MapPin size={14} className="shrink-0 mt-0.5" /> Jl. Sisingamangaraja, Jakarta Selatan</li>
            <li className="flex gap-2"><Phone size={14} className="shrink-0 mt-0.5" /> 1500-244 (Layanan ATR/BPN)</li>
            <li className="flex gap-2"><Mail size={14} className="shrink-0 mt-0.5" /> humas@atrbpn.go.id</li>
          </ul>
        </div>
      </div>
      <div className="border-t border-white/10 py-4 text-center text-[11px] text-slate-500">
        &copy; {new Date().getFullYear()} Kementerian ATR/BPN. Seluruh hak cipta dilindungi.
      </div>
    </footer>
  )
}

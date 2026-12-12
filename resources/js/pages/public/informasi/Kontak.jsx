import { MapPin, Phone, Mail, Clock } from 'lucide-react'

export default function Kontak() {
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-12">
      <h1 className="text-2xl font-extrabold text-slate-900 mb-2">Kontak Kami</h1>
      <p className="text-sm text-slate-500 mb-8">Hubungi Kementerian ATR/BPN untuk pertanyaan, pengaduan, atau informasi lebih lanjut.</p>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="card p-5 flex gap-3">
          <MapPin size={20} className="text-blue-600 shrink-0" />
          <div>
            <h3 className="font-semibold text-slate-800 text-sm">Alamat Kantor Pusat</h3>
            <p className="text-xs text-slate-500 mt-1">Jl. H. Agus Salim No. 58, Jakarta Pusat, DKI Jakarta</p>
          </div>
        </div>
        <div className="card p-5 flex gap-3">
          <Phone size={20} className="text-blue-600 shrink-0" />
          <div>
            <h3 className="font-semibold text-slate-800 text-sm">Layanan Informasi</h3>
            <p className="text-xs text-slate-500 mt-1">1500-244 (Senin&ndash;Jumat, 08.00&ndash;16.00 WIB)</p>
          </div>
        </div>
        <div className="card p-5 flex gap-3">
          <Mail size={20} className="text-blue-600 shrink-0" />
          <div>
            <h3 className="font-semibold text-slate-800 text-sm">Email</h3>
            <p className="text-xs text-slate-500 mt-1">humas@atrbpn.go.id</p>
          </div>
        </div>
        <div className="card p-5 flex gap-3">
          <Clock size={20} className="text-blue-600 shrink-0" />
          <div>
            <h3 className="font-semibold text-slate-800 text-sm">Jam Layanan</h3>
            <p className="text-xs text-slate-500 mt-1">Senin&ndash;Jumat, 08.00&ndash;16.00 WIB (di luar hari libur nasional)</p>
          </div>
        </div>
      </div>
    </div>
  )
}

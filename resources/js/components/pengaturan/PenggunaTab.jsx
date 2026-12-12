import { Link } from 'react-router-dom'
import { Users, ArrowRight } from 'lucide-react'
import { useAuth } from '../../auth/AuthContext.jsx'

// Peran kerja modul Penilaian Ahli Kantah & Survei Lapangan: semua validator adalah penilai, ditambah admin.
const PERAN = [
  { nama: 'Validator (penilai)', warna: 'bg-teal-100 text-teal-700', tugas: 'Menilai klaim di antriannya sendiri (Bagian A), mengisi konfirmasi titik lapangan yang ditugaskan (Bagian B), mengatur konfigurasi sampel/seed, serta melihat semua antrian, hasil, dan ekspor.', batas: 'Tidak melihat skor model atau penanda kontrol/ganda; hanya mengubah penilaian miliknya sendiri. Perubahan batch tercatat di log. Dikenali dari tipe akun validator.' },
  { nama: 'Admin', warna: 'bg-purple-100 text-purple-700', tugas: 'Superuser: mengelola akun, peran, dan Kantah.', batas: 'Perubahan tercatat di log.' },
]

/**
 * Tab "Pengguna" sebelumnya memuat daftar contoh (Admin/Supervisor/Operator) yang tidak terhubung
 * ke akun asli. Daftar akun dan penetapan peran sekarang hanya di Manajemen Pengguna (khusus admin);
 * tab ini menjadi ringkasan peran supaya tidak ada dua sumber yang saling bertentangan.
 */
export default function PenggunaTab() {
  const { user } = useAuth()

  return (
    <div className="card p-4">
      <div className="flex items-start justify-between gap-3 mb-4">
        <div>
          <h2 className="font-semibold text-slate-800 text-sm">Peran Pengguna</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Akun dan penetapan peran dikelola di Manajemen Pengguna. Berikut peran modul Penilaian Ahli Kantah &amp; Survei Lapangan.
          </p>
        </div>
        {user?.role === 'admin' && (
          <Link to="/admin/manajemen/pengguna"
            className="shrink-0 flex items-center gap-1.5 text-xs font-medium bg-blue-600 text-white px-3 py-2 rounded-lg hover:bg-blue-700">
            <Users size={14} /> Manajemen Pengguna <ArrowRight size={13} />
          </Link>
        )}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="text-slate-400 text-left border-b border-slate-100">
              <th className="py-2 pr-2 font-medium">Peran</th>
              <th className="py-2 pr-2 font-medium">Tugas</th>
              <th className="py-2 font-medium">Batasan</th>
            </tr>
          </thead>
          <tbody>
            {PERAN.map((p) => (
              <tr key={p.nama} className="border-b border-slate-50 last:border-0 align-top">
                <td className="py-2.5 pr-2 whitespace-nowrap">
                  <span className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${p.warna}`}>{p.nama}</span>
                </td>
                <td className="py-2.5 pr-2 text-slate-700">{p.tugas}</td>
                <td className="py-2.5 text-slate-500">{p.batas}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

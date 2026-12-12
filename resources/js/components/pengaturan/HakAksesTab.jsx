import { useEffect, useState } from 'react'
import { Check, X } from 'lucide-react'
import { apiGet } from '../../api/client.js'

export default function HakAksesTab() {
  const [data, setData] = useState(null)

  useEffect(() => {
    apiGet('/pengaturan/hak-akses').then(setData)
  }, [])

  if (!data) return null

  return (
    <div className="card p-4">
      <h2 className="font-semibold text-slate-800 text-sm mb-1">Matriks Hak Akses per Peran</h2>
      <p className="text-xs text-slate-500 mb-4">
        Hak akses modul Penilaian Ahli Kantah &amp; Survei Lapangan per peran (spesifikasi v0.4). Hanya untuk dibaca:
        hak akses ditegakkan di server dan tidak dapat diubah dari halaman ini. Penetapan peran dilakukan di Manajemen Pengguna.
      </p>

      <div className="overflow-x-auto">
        <table className="w-full text-xs min-w-[560px]">
          <thead>
            <tr className="text-slate-400 text-left border-b border-slate-100">
              <th className="py-2 pr-2 font-medium">Fitur / Izin</th>
              {data.peran.map((p) => (
                <th key={p} className="py-2 px-2 font-medium text-center">{p}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.izin.map((row) => (
              <tr key={row.label} className="border-b border-slate-50 last:border-0">
                <td className="py-2.5 pr-2 text-slate-700">{row.label}</td>
                {data.peran.map((p) => (
                  <td key={p} className="py-2.5 px-2 text-center">
                    <span
                      title={row.akses[p] ? 'Boleh' : 'Tidak boleh'}
                      className={`w-6 h-6 rounded-md inline-flex items-center justify-center ${
                        row.akses[p] ? 'bg-emerald-100 text-emerald-600' : 'bg-slate-100 text-slate-300'
                      }`}
                    >
                      {row.akses[p] ? <Check size={14} /> : <X size={14} />}
                    </span>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

    </div>
  )
}

import { useEffect, useState } from 'react'
import { Link2, Unlink, Copy, RefreshCw, Check } from 'lucide-react'
import { apiGet } from '../../api/client.js'
import { formatDate } from '../../utils/format.js'

export default function IntegrasiTab() {
  const [data, setData] = useState(null)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    apiGet('/pengaturan/integrasi').then(setData)
  }, [])

  const toggleConnect = (key) => {
    setData((d) => ({
      ...d,
      layanan: d.layanan.map((l) =>
        l.key === key
          ? { ...l, status: l.status === 'terhubung' ? 'belum_terhubung' : 'terhubung', terakhir_sinkron: l.status === 'terhubung' ? null : new Date().toISOString() }
          : l
      ),
    }))
  }

  const copyKey = async () => {
    try {
      await navigator.clipboard.writeText(data.api_key)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      // clipboard unavailable, ignore silently
    }
  }

  if (!data) return null

  return (
    <div className="space-y-4">
      <div className="card p-4">
        <h2 className="font-semibold text-slate-800 text-sm mb-1">Integrasi Sistem Eksternal</h2>
        <p className="text-xs text-slate-500 mb-4">Hubungkan sistem ini dengan basis data pertanahan nasional dan layanan pemerintah lainnya.</p>

        <div className="space-y-2.5">
          {data.layanan.map((l) => (
            <div key={l.key} className="flex items-center justify-between gap-3 p-3 rounded-lg border border-slate-200">
              <div className="min-w-0">
                <p className="text-sm font-medium text-slate-800 truncate">{l.nama}</p>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  {l.status === 'terhubung' ? `Sinkron terakhir: ${formatDate(l.terakhir_sinkron)}` : 'Belum terhubung'}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${l.status === 'terhubung' ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>
                  {l.status === 'terhubung' ? 'Terhubung' : 'Belum Terhubung'}
                </span>
                <button
                  onClick={() => toggleConnect(l.key)}
                  className={`flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg border ${
                    l.status === 'terhubung' ? 'border-red-200 text-red-600 hover:bg-red-50' : 'border-blue-600 text-blue-600 hover:bg-blue-50'
                  }`}
                >
                  {l.status === 'terhubung' ? <><Unlink size={13} /> Putuskan</> : <><Link2 size={13} /> Hubungkan</>}
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="card p-4">
        <h2 className="font-semibold text-slate-800 text-sm mb-1">API Key</h2>
        <p className="text-xs text-slate-500 mb-3">Gunakan kunci ini untuk mengakses data sistem ini dari aplikasi eksternal.</p>
        <div className="flex items-center gap-2">
          <code className="flex-1 text-xs bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-slate-600 truncate">{data.api_key}</code>
          <button onClick={copyKey} className="flex items-center gap-1.5 text-xs font-medium border border-slate-300 rounded-lg px-3 py-2 text-slate-600 hover:bg-slate-50 shrink-0">
            {copied ? <Check size={13} className="text-emerald-600" /> : <Copy size={13} />} {copied ? 'Tersalin' : 'Salin'}
          </button>
          <button className="flex items-center gap-1.5 text-xs font-medium border border-slate-300 rounded-lg px-3 py-2 text-slate-600 hover:bg-slate-50 shrink-0">
            <RefreshCw size={13} /> Regenerasi
          </button>
        </div>
      </div>
    </div>
  )
}

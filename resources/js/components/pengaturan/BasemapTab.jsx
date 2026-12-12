import { useEffect, useState } from 'react'
import { Satellite, Map as MapIcon, Mountain } from 'lucide-react'
import { apiGet } from '../../api/client.js'

const ICONS = { satelit: Satellite, jalan: MapIcon, topografi: Mountain }
const PREVIEW_BG = {
  satelit: 'linear-gradient(135deg, #16341f, #3f5f34, #7a8f4a)',
  jalan: 'linear-gradient(135deg, #eef2f7, #cbd5e1)',
  topografi: 'linear-gradient(135deg, #b45309, #d97706, #fbbf24)',
}

export default function BasemapTab() {
  const [list, setList] = useState([])
  const [savedMsg, setSavedMsg] = useState('')

  useEffect(() => {
    apiGet('/pengaturan/basemap').then(setList)
  }, [])

  const select = (key) => {
    setList((ls) => ls.map((b) => ({ ...b, aktif: b.key === key })))
    setSavedMsg(`Basemap default diubah ke "${list.find((b) => b.key === key)?.nama}".`)
  }

  return (
    <div className="card p-4">
      <h2 className="font-semibold text-slate-800 text-sm mb-1">Basemap Default</h2>
      <p className="text-xs text-slate-500 mb-4">Pilih basemap yang akan digunakan sebagai default pada halaman Peta (WebGIS) dan Analitik.</p>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {list.map((b) => {
          const Icon = ICONS[b.key] || MapIcon
          return (
            <button
              key={b.key}
              onClick={() => select(b.key)}
              className={`text-left rounded-xl border overflow-hidden transition-colors ${
                b.aktif ? 'border-blue-500 ring-2 ring-blue-100' : 'border-slate-200 hover:border-slate-300'
              }`}
            >
              <div className="h-24 flex items-center justify-center" style={{ background: PREVIEW_BG[b.key] }}>
                <Icon size={26} className="text-white/90" />
              </div>
              <div className="p-3">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-medium text-slate-800">{b.nama}</p>
                  {b.aktif && <span className="text-[10px] font-semibold text-blue-600 bg-blue-50 px-2 py-0.5 rounded-full">Aktif</span>}
                </div>
                <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">{b.deskripsi}</p>
              </div>
            </button>
          )
        })}
      </div>

      {savedMsg && <p className="text-xs text-emerald-600 font-medium mt-4">{savedMsg}</p>}
    </div>
  )
}

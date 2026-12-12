import { useEffect, useState } from 'react'
import { apiGet, apiPut } from '../../api/client.js'

export default function ThresholdBobotTab() {
  const [rows, setRows] = useState([])
  const [saving, setSaving] = useState(false)
  const [savedMsg, setSavedMsg] = useState('')

  useEffect(() => {
    apiGet('/pengaturan/threshold').then(setRows)
  }, [])

  const updateRow = (id, field, value) => {
    setRows((rs) => rs.map((r) => (r.id === id ? { ...r, [field]: Number(value) } : r)))
    setSavedMsg('')
  }

  const save = async () => {
    setSaving(true)
    await apiPut('/pengaturan/threshold', { items: rows })
    setSaving(false)
    setSavedMsg('Threshold tersimpan untuk semua jenis anomali.')
  }

  return (
    <div className="card p-4">
      <div className="flex items-center justify-between mb-1">
        <h2 className="font-semibold text-slate-800 text-sm">Threshold Selisih Luas per Jenis Anomali</h2>
      </div>
      <p className="text-xs text-slate-500 mb-4">
        Ambang batas persentase selisih luas (Surat Ukur vs Geometri) yang menentukan tingkat keparahan otomatis oleh sistem deteksi AI.
      </p>

      <div className="overflow-x-auto">
        <table className="w-full text-xs min-w-[560px]">
          <thead>
            <tr className="text-slate-400 text-left border-b border-slate-100">
              <th className="py-2 pr-2 font-medium">Jenis Anomali</th>
              <th className="py-2 px-2 font-medium text-center">Rendah (%)</th>
              <th className="py-2 px-2 font-medium text-center">Sedang (%)</th>
              <th className="py-2 px-2 font-medium text-center">Tinggi (%)</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-b border-slate-50 last:border-0">
                <td className="py-2.5 pr-2">
                  <span className="flex items-center gap-2 font-medium text-slate-700">
                    <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: r.warna }} />
                    {r.nama}
                  </span>
                </td>
                {['threshold_rendah', 'threshold_sedang', 'threshold_tinggi'].map((field) => (
                  <td key={field} className="py-2.5 px-2">
                    <input
                      type="number"
                      step="0.5"
                      value={r[field]}
                      onChange={(e) => updateRow(r.id, field, e.target.value)}
                      className="w-20 mx-auto block text-sm border border-slate-300 rounded-lg px-2 py-1.5 text-center"
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {savedMsg && <p className="text-xs text-emerald-600 font-medium mt-3">{savedMsg}</p>}

      <div className="flex justify-end mt-4">
        <button onClick={save} disabled={saving} className="text-sm bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 disabled:opacity-60">
          {saving ? 'Menyimpan...' : 'Simpan Semua Threshold'}
        </button>
      </div>
    </div>
  )
}

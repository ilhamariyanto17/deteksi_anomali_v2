import { formatNumber } from '../utils/format.js'

/**
 * Isi dropdown satu jenis duplikat (ID / NIB / geometri): jumlah GRUP kembar yang terdampak
 * dibanding jumlah BARIS (bidang) yang ditandai duplikat.
 *
 * Satu ID yang muncul 2 kali menghasilkan 2 baris tapi hanya 1 grup, jadi jumlah baris bisa
 * berlipat dari jumlah grup sebenarnya. Grup dihitung per project: ID / NIB / bentuk yang sama di
 * project berbeda dianggap grup berbeda.
 *
 * `rincian` = { baris, grup } dari backend (BerandaController -> `rincian_duplikat.<jenis>`).
 */
export default function RincianDuplikat({ rincian, satuan = 'Grup' }) {
  const baris = rincian?.baris ?? 0
  const grup = rincian?.grup ?? 0

  if (baris === 0) {
    return <p className="text-[11px] text-slate-400 py-1">Tidak ada data duplikat pada data ini.</p>
  }

  return (
    <table className="w-full text-[11px]">
      <thead>
        <tr className="text-slate-400">
          <th className="text-left font-medium pb-1">Keterangan</th>
          <th className="text-right font-medium pb-1">Jumlah</th>
        </tr>
      </thead>
      <tbody>
        <tr className="border-t border-slate-100 text-slate-600">
          <td className="py-1 font-medium">{satuan} terdampak</td>
          <td className="py-1 text-right font-semibold text-slate-800">{formatNumber(grup)}</td>
        </tr>
        <tr className="border-t border-slate-100 text-slate-600">
          <td className="py-1 font-medium">Baris / bidang duplikat</td>
          <td className="py-1 text-right font-semibold text-slate-800">{formatNumber(baris)}</td>
        </tr>
      </tbody>
    </table>
  )
}

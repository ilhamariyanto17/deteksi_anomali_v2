import { formatNumber } from '../utils/format.js'

/**
 * Rincian kategori "ID Persil duplikat": jumlah BARIS bermasalah dibanding
 * jumlah PERSIL (ID) yang terdampak.
 *
 * Satu ID yang muncul 2 kali menghasilkan 2 baris anomali tapi hanya 1 persil,
 * jadi angka "Jumlah" pada kategori ini (dihitung per baris) bisa kira-kira
 * berlipat dari jumlah persil sebenarnya. Persil dihitung per project: ID yang
 * sama di project berbeda dianggap persil berbeda.
 *
 * `rincian` = { baris, persil } dari backend
 * (BerandaController::rincianIdDuplikat -> `rincian_id_duplikat`).
 */
export default function RincianIdDuplikat({ rincian }) {
  const baris = rincian?.baris ?? 0
  const persil = rincian?.persil ?? 0

  if (baris === 0) {
    return <p className="text-[11px] text-slate-400 py-1">Tidak ada ID Persil duplikat pada data ini.</p>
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
          <td className="py-1 font-medium">Persil (ID) terdampak</td>
          <td className="py-1 text-right font-semibold text-slate-800">{formatNumber(persil)}</td>
        </tr>
        <tr className="border-t border-slate-100 text-slate-600">
          <td className="py-1 font-medium">Baris / bidang duplikat</td>
          <td className="py-1 text-right font-semibold text-slate-800">{formatNumber(baris)}</td>
        </tr>
      </tbody>
    </table>
  )
}
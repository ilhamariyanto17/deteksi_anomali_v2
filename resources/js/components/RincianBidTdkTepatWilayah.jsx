import { formatNumber, formatPercent } from '../utils/format.js'

const BARIS = [
  ['sistematik', 'Sistematik'],
  ['non_sistematik', 'Non-sistematik'],
]

/**
 * Jumlah bidang "Bidang tidak tepat" menurut sifatnya (Sistematik /
 * Non-sistematik), dibaca dari keterangan bidang (kolom `keterangan` SHP).
 *
 * HANYA bidang yang punya keterangan itu yang ditampilkan — baris dengan
 * jumlah 0 disembunyikan, dan bidang tidak tepat tanpa keterangan tidak ikut.
 *
 * Dipakai di dua tempat (chevron kategori "Bidang tidak tepat"):
 *  - Impor Data  -> kartu "Rincian Anomali per Jenis"
 *  - Beranda     -> daftar "Distribusi 7 Kategori Anomali"
 *
 * `rincian` = { total, sistematik, non_sistematik } dari backend
 * (ShpFeature::rekapSifatBidTdkTepat).
 */
export default function RincianSifatBidangTdkTepat({ rincian, totalAnomali = null }) {
  // Kalau `totalAnomali` diisi (Beranda), tiap angka diberi persentase terhadap total anomali,
  // jadi nyambung dengan persentase induk "Bidang tidak tepat". Kosong (Impor Data) = tanpa persen.
  const persen = (nilai) => (totalAnomali > 0 ? (
    <span className="text-[10px] font-normal text-slate-400 tabular-nums">({formatPercent(((nilai ?? 0) / totalAnomali) * 100, 2)})</span>
  ) : null)
  const baris = BARIS.filter(([kode]) => (rincian?.[kode] ?? 0) > 0)

  if (baris.length === 0 && (rincian?.tanpa_keterangan ?? 0) === 0) {
    return <p className="text-[11px] text-slate-400 py-1">Belum ada keterangan sistematik / non-sistematik pada data ini.</p>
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
        {baris.map(([kode, label]) => (
          <tr key={kode} className="border-t border-slate-100 text-slate-600">
            <td className="py-1 font-medium">{label}</td>
            <td className="py-1 text-right font-semibold text-slate-800">{formatNumber(rincian[kode])}{persen(rincian[kode])}</td>
          </tr>
        ))}
        {(rincian?.tanpa_keterangan ?? 0) > 0 && (
          <tr className="border-t border-slate-100 text-slate-600">
            <td className="py-1 font-medium" title="Bidang tidak tepat yang keterangannya tidak memuat sistematik / non-sistematik">Tanpa keterangan</td>
            <td className="py-1 text-right font-semibold text-slate-800">{formatNumber(rincian.tanpa_keterangan)}{persen(rincian.tanpa_keterangan)}</td>
          </tr>
        )}
        {(baris.length > 1 || (rincian?.tanpa_keterangan ?? 0) > 0) && (
          <tr className="border-t border-slate-200 text-slate-600">
            <td className="py-1 font-medium">Total</td>
            <td className="py-1 text-right font-semibold text-slate-800">{formatNumber((rincian.total ?? 0) + (rincian.tanpa_keterangan ?? 0))}{persen((rincian.total ?? 0) + (rincian.tanpa_keterangan ?? 0))}</td>
          </tr>
        )}
      </tbody>
    </table>
  )
}
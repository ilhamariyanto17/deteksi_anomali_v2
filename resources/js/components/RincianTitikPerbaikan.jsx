import { formatNumber, formatPercent } from '../utils/format.js'

/**
 * Tiga kelompok yang berdiri sendiri. `kodeLabel` = kode filter peta saat NAMA barisnya diklik,
 * `kodeSel(cara)` = kode filter saat sel Manual / Otomatis diklik (lihat utils/overlapGap.js).
 *
 *  - Overlap-gap : overlap dan gap sekaligus, atau hanya OTHER.
 *  - Overlap     : overlap tanpa gap (boleh disertai OTHER).
 *  - Gap         : gap tanpa overlap (boleh disertai OTHER).
 * Ketiganya saling lepas: satu bidang hanya masuk satu baris. Klik nama baris -> semua cara
 * perbaikan untuk baris itu; klik angka Manual/Otomatis -> hanya cara itu.
 */
const BARIS = [
  {
    kode: 'overlap_gap',
    label: 'Overlap-gap',
    hint: 'Overlap dan gap sekaligus, atau hanya OTHER',
    kodeLabel: 'og_semua',
    kodeSel: (cara) => `og_${cara}`,
    titleLabel: 'Klik untuk menampilkan semua bidang overlap-gap di peta',
  },
  {
    kode: 'overlap',
    label: 'Overlap',
    hint: 'Overlap tanpa gap',
    kodeLabel: 'overlap_semua',
    kodeSel: (cara) => `overlap_${cara}`,
    titleLabel: 'Klik untuk menampilkan bidang yang hanya overlap (tanpa gap)',
  },
  {
    kode: 'gap',
    label: 'Gap',
    hint: 'Gap tanpa overlap',
    kodeLabel: 'gap_semua',
    kodeSel: (cara) => `gap_${cara}`,
    titleLabel: 'Klik untuk menampilkan bidang yang hanya gap (tanpa overlap)',
  },
]

/**
 * Tabel kecil jumlah bidang Overlap-gap / Overlap / Gap menurut cara perbaikannya
 * (Manual / Otomatis), dari kolom `keterangan` pada BIDANG tanah
 * (cara perbaikan: kata manual / otomatis).
 *
 * Dipakai di dua tempat (chevron kategori "Overlap-gap"):
 *  - Impor Data  -> kartu "Rincian Anomali per Jenis"      (tanpa onPilih: hanya angka)
 *  - Dashboard   -> daftar "Distribusi Kategori Anomali"   (dengan onPilih: bisa diklik -> filter peta)
 *
 * `rincian` = { total, overlap_gap: {manual, otomatis, lainnya, total}, overlap: {...}, gap: {...} }
 * dari backend (ShpFeature::rekapOverlapGapKeterangan). Kolom Total menampilkan persentasenya
 * terhadap total bidang overlap-gap (`rincian.total`), mis. 2.000(50,0%). Kolom "Lainnya" (keterangan tanpa kata
 * manual / otomatis) hanya muncul kalau ada isinya.
 */
export default function RincianTitikPerbaikan({ rincian, aktif = null, onPilih = null, totalUnik = null, totalAnomali = null }) {
  const kelas = (kodeAktif) =>
    `px-1.5 rounded hover:bg-slate-200/70 ${aktif === kodeAktif ? 'bg-blue-100 text-blue-700 font-semibold' : ''}`

  // Dua mode persentase:
  //  - `totalAnomali` diisi (Dashboard): SEMUA angka (Manual, Otomatis, Lainnya, Total, dan baris unik)
  //    dibagi total anomali, jadi nyambung dengan persentase induk Overlap-gap (mis. 44,67%) dan
  //    angka-angka di dalamnya merupakan pecahan dari 44,67% itu, bukan 100%.
  //  - `totalAnomali` kosong (Impor Data): hanya kolom Total, dibagi total bidang overlap-gap.
  const modaAnomali = totalAnomali !== null && totalAnomali > 0
  const penyebut = modaAnomali ? totalAnomali : (rincian?.total ?? 0)
  const digit = modaAnomali ? 2 : 1
  const persen = (nilai) => (
    <span className="text-[10px] font-normal text-slate-400 tabular-nums">
      ({formatPercent(penyebut > 0 ? ((nilai ?? 0) / penyebut) * 100 : 0, digit)})
    </span>
  )
  // Persentase di bawah angka Manual/Otomatis/Lainnya (hanya moda Dashboard).
  const persenBawah = (nilai) => (modaAnomali
    ? <span className="block text-[10px] leading-tight font-normal text-slate-400 tabular-nums">{formatPercent(penyebut > 0 ? ((nilai ?? 0) / penyebut) * 100 : 0, digit)}</span>
    : null)

  // Sel Manual/Otomatis jadi tombol kalau `onPilih` diberikan (Dashboard).
  const sel = (baris, cara, nilai) => {
    const kodePilih = baris.kodeSel(cara)
    if (!onPilih) return formatNumber(nilai ?? 0)
    return (
      <button
        type="button"
        onClick={() => onPilih(kodePilih)}
        title={`Klik untuk menampilkan ${baris.label} ${cara} di peta`}
        className={kelas(kodePilih)}
      >
        {formatNumber(nilai ?? 0)}
      </button>
    )
  }

  // Nama baris jadi tombol: klik -> semua bidang untuk jenis itu (manual + otomatis + lainnya).
  const labelBaris = (baris) => {
    const isi = (
      <>
        <span className="font-medium">{baris.label}</span>
        <span className="block text-[10px] leading-tight font-normal text-slate-400">{baris.hint}</span>
      </>
    )
    if (!onPilih) return isi
    return (
      <button
        type="button"
        onClick={() => onPilih(baris.kodeLabel)}
        title={baris.titleLabel}
        className={`text-left px-1.5 -mx-1.5 rounded hover:bg-slate-200/70 ${aktif === baris.kodeLabel ? 'bg-blue-100 text-blue-700' : ''}`}
      >
        {isi}
      </button>
    )
  }

  if (!rincian || !rincian.total) {
    return <p className="text-[11px] text-slate-400 py-1">Belum ada bidang overlap-gap pada data ini.</p>
  }

  const adaLainnya = BARIS.some(({ kode }) => (rincian[kode]?.lainnya ?? 0) > 0)

  return (
    <table className="w-full text-[11px]">
      <thead>
        <tr className="text-slate-400">
          <th className="text-left font-medium pb-1">Jenis</th>
          <th className="text-right font-medium pb-1">Manual</th>
          <th className="text-right font-medium pb-1">Otomatis</th>
          {adaLainnya && (
            <th className="text-right font-medium pb-1" title="Keterangan tidak memuat kata manual atau otomatis">Lainnya</th>
          )}
          <th className="text-right font-medium pb-1">Total</th>
        </tr>
      </thead>
      <tbody>
        {BARIS.map((baris) => {
          const r = rincian[baris.kode] ?? {}
          return (
            <tr key={baris.kode} className="border-t border-slate-100 text-slate-600 align-top">
              <td className="py-1">{labelBaris(baris)}</td>
              <td className="py-1 text-right">{sel(baris, 'manual', r.manual)}{persenBawah(r.manual)}</td>
              <td className="py-1 text-right">{sel(baris, 'otomatis', r.otomatis)}{persenBawah(r.otomatis)}</td>
              {adaLainnya && <td className="py-1 text-right">{formatNumber(r.lainnya ?? 0)}{persenBawah(r.lainnya)}</td>}
              <td className="py-1 text-right whitespace-nowrap font-semibold text-slate-800">{formatNumber(r.total ?? 0)}{persen(r.total)}</td>
            </tr>
          )
        })}
        {totalUnik !== null && (
          <tr className="border-t border-slate-200 text-slate-500">
            <td
              className="py-1"
              colSpan={adaLainnya ? 4 : 3}
              title="Jumlah bidang berflag overlap-gap; sama dengan jumlah ketiga baris di atas"
            >
              Bidang overlap-gap (unik)
            </td>
            <td className="py-1 text-right whitespace-nowrap font-semibold text-slate-800">{formatNumber(totalUnik)}{persen(totalUnik)}</td>
          </tr>
        )}
      </tbody>
    </table>
  )
}
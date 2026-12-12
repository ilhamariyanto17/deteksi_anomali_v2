/**
 * Rincian "Overlap-gap" (dipakai tabel rincian di Dashboard + filter peta).
 *
 * Kelompok dibaca dari kolom `overlap_ga` (OVERLAPGAP di SHP) yang nilainya dipisah koma bila lebih
 * dari satu jenis. Tiga kelompok SALING LEPAS (satu bidang hanya masuk satu), sama dengan backend
 * ShpFeature::kondisiOverlapGap():
 *  - overlap     : memuat "overlap" tanpa "gap" (boleh disertai OTHER, mis. hole/sliver)
 *  - gap         : memuat "gap" tanpa "overlap" (boleh disertai OTHER)
 *  - overlap_gap : sisanya — memuat keduanya, atau tidak memuat keduanya (mis. hanya OTHER)
 * Cara perbaikan (manual / otomatis) dibaca dari kata di kolom `keterangan`.
 *
 * Kode filter yang dihasilkan tabel (dikirim ke onPilih -> selectedKategoriKode di Dashboard):
 *  - 'og_semua' / 'overlap_semua' / 'gap_semua' : klik nama baris (manual + otomatis + lainnya)
 *  - 'og_manual' / 'og_otomatis'                : sel baris Overlap-gap
 *  - 'overlap_manual' / 'overlap_otomatis'      : sel baris Overlap
 *  - 'gap_manual' / 'gap_otomatis'              : sel baris Gap
 */

/** Kode rincian yang MENYARING PETA lewat CQL (tidak mengganti SLD kategori). */
export const KODE_OVERLAP_GAP_RINCIAN = [
  'og_semua', 'og_manual', 'og_otomatis',
  'overlap_semua', 'overlap_manual', 'overlap_otomatis',
  'gap_semua', 'gap_manual', 'gap_otomatis',
]

const ilike = (kolom, teks) => `${kolom} ILIKE '${teks}'`
const atau = (daftar) => `(${daftar.join(' OR ')})`

/** Kolom memuat token `nama` (dipisah koma) — padanan regex backend. */
const memuat = (nama) => atau([
  nama, `${nama} `, ` ${nama}`, `${nama},%`, `%,${nama}`, `%,${nama},%`, `%, ${nama}`, `%, ${nama},%`,
].map((t) => ilike('overlap_ga', t)))

const ADA_OVERLAP = memuat('overlap')
const ADA_GAP = memuat('gap')

/** Kelompok -> filter CQL (GeoServer hanya punya LIKE/ILIKE, tanpa regex). */
const KELOMPOK = {
  overlap: `(anomali_overlap_gap = true AND ${ADA_OVERLAP} AND NOT ${ADA_GAP})`,
  gap: `(anomali_overlap_gap = true AND ${ADA_GAP} AND NOT ${ADA_OVERLAP})`,
  // IS NULL: bidang Non Bidang tanpa isian overlap/gap juga termasuk kelompok ini.
  og: `(anomali_overlap_gap = true AND (overlap_ga IS NULL OR (${ADA_OVERLAP} AND ${ADA_GAP}) OR (NOT ${ADA_OVERLAP} AND NOT ${ADA_GAP})))`,
}

const MANUAL = "keterangan ILIKE '%manual%'"
const OTOMATIS = "keterangan ILIKE '%otomatis%' AND NOT keterangan ILIKE '%manual%'"

/** CQL_FILTER (GeoServer, ILIKE) untuk kode rincian. null kalau bukan kode rincian. */
export function cqlOverlapGap(kode) {
  const [kelompok, cara] = String(kode).split('_')
  if (!KODE_OVERLAP_GAP_RINCIAN.includes(kode) || !KELOMPOK[kelompok]) return null
  if (cara === 'manual') return `${KELOMPOK[kelompok]} AND ${MANUAL}`
  if (cara === 'otomatis') return `${KELOMPOK[kelompok]} AND ${OTOMATIS}`
  return KELOMPOK[kelompok]
}

/** Label singkat untuk keterangan "Kategori: ..." di atas peta. */
export function labelOverlapGap(kode) {
  const cara = kode.endsWith('_manual') ? ' Manual' : kode.endsWith('_otomatis') ? ' Otomatis' : ''
  if (kode.startsWith('og_')) return `Overlap-gap${cara}`
  if (kode.startsWith('gap_')) return `Gap${cara}`
  if (kode.startsWith('overlap_')) return `Overlap${cara}`
  return kode
}

/** Nama jenis per bidang, sama dengan ShpFeature::labelOverlapGap(). */
export function namaOverlapGap(overlapGa) {
  const token = String(overlapGa ?? '').split(',').map((t) => t.trim()).filter(Boolean)
  const kecil = token.map((t) => t.toLowerCase())
  const o = kecil.includes('overlap')
  const g = kecil.includes('gap')
  const label = o && !g ? 'Overlap' : g && !o ? 'Gap' : 'Overlap-gap'
  const lain = token.filter((t) => !['overlap', 'gap', 'true', 't', 'ya', 'y', '1'].includes(t.toLowerCase()))
  return lain.length ? `${label} (${lain.join(', ')})` : label
}

// Klasifikasi penanganan per jenis anomali (draf-penanganan-2026-11-30, prototipe v7; belum ketentuan ATR/BPN).
// Dasar: KETERANGAN (token dipisah ";") dan SUMBER_GEOM pada berkas anomali sebelum cleansing.

export const VERSI_ATURAN = 'draf-penanganan-2026-11-30'

export const KELAS = {
  cek: 'Perlu dicek Kantah',
  cleansing: 'Bisa diatasi cleansing',
  geser: 'Bisa digeser (sistematik)',
  belum: 'Belum ada dasar klasifikasi',
}
export const URUT_KELAS = ['cek', 'cleansing', 'geser', 'belum']
export const WARNA_KELAS = { cek: '#c2410c', cleansing: '#2563eb', geser: '#0f766e', belum: '#94a3b8' }
export const BADGE_KELAS = {
  cek: 'bg-orange-50 text-orange-800',
  cleansing: 'bg-blue-50 text-blue-700',
  geser: 'bg-teal-50 text-teal-800',
  belum: 'bg-slate-100 text-slate-600',
}

/** [kode, label, kandidat nama kolom sistem di berkas (1)] */
export const JENIS = [
  ['overlap_gap', 'Overlap/Gap', ['OVERLAPGAP']],
  ['luar_adm', 'Di Luar ADM', ['BATAS_ADM']],
  ['luas_su', 'Luas Tidak Sesuai SU', ['LUAS_SU']],
  ['potong_tahu', 'Bentuk Seragam/Potong Tahu', ['LUASSERAGA', 'LUASSERAGAM']],
  ['luas_tidak_wajar', 'Luas Tidak Wajar', ['LU_TDK_WAJ']],
  ['non_bidang', 'Non Bidang', ['NON_BIDANG']],
  ['shift', 'Bidang Tidak Tepat/Shift', ['BIDTDKTEPA']],
]
export const LABEL_JENIS = Object.fromEntries(JENIS.map(([k, l]) => [k, l]))

export const labelKelas = (jenis, kelas) => {
  if (jenis === 'shift' && kelas === 'cek') return 'Non-sistematik (perlu dicek Kantah)'
  if (jenis === 'shift' && kelas === 'geser') return 'Sistematik (bisa digeser)'
  return KELAS[kelas] || kelas
}

const RE = {
  man: /(overlap|gap|og):\s*manual/i,
  oto: /(overlap|gap):\s*otomatis/i,
  nonsis: /non-sistematik/i,
  sis: /(^|;)\s*sistematik/i,
}
export const tokens = (ket) => String(ket || '').split(';').map((t) => t.trim()).filter(Boolean)
const subLtw = (ket) => ['luas terlalu kecil', 'luas-SHM', 'luas-pertanian'].filter((t) => String(ket || '').includes(t))
const subNb = (ket) => [['Jalan', 'jalan'], ['Sungai', 'sungai'], ['Rel Kereta Api', 'rel KA']].filter(([t]) => String(ket || '').includes(t)).map(([, l]) => l)
const ogTok = (ket) => tokens(ket).filter((t) => /^(overlap|gap|og):/i.test(t))

/** Kelas satu jenis anomali pada satu bidang. `ket` = KETERANGAN, `sg` = SUMBER_GEOM (boleh kosong). */
export function kelasJenis(jenis, ket, sg) {
  ket = ket || ''
  sg = String(sg || '')
  const r = (kelas, sub, dasar, extra) => ({ jenis, kelas, label: labelKelas(jenis, kelas), sub: sub || '', dasar: dasar || '', ...(extra || {}) })
  if (jenis === 'overlap_gap') {
    const tok = ogTok(ket).join('; ')
    const kt = RE.man.test(ket) ? 'cek' : RE.oto.test(ket) ? 'cleansing' : ''
    const ks = /otomatis/i.test(sg) ? 'cleansing' : /manual/i.test(sg) ? 'cek' : ''
    const konflik = !!(kt && ks && kt !== ks)
    const tanpaLabel = /tanpa label/i.test(sg)
    if (kt) return r(kt, tok, 'KETERANGAN', { konflik, sg, tanpaLabel })
    if (ks) return r(ks, '', `SUMBER_GEOM ${sg}`, { konflik: false, sg, tanpaLabel })
    return r('belum', '', 'tidak ada token overlap/gap', { sg, tanpaLabel })
  }
  if (jenis === 'shift') {
    if (RE.nonsis.test(ket)) return r('cek', 'non-sistematik', 'KETERANGAN')
    if (RE.sis.test(ket)) return r('geser', 'sistematik', 'KETERANGAN')
    return r('belum', '', 'tidak ada token sistematik/non-sistematik')
  }
  if (jenis === 'potong_tahu') return r('cek', /potong-tahu/i.test(ket) ? 'potong-tahu' : '', 'jenis anomali')
  if (jenis === 'luas_tidak_wajar') return r('cek', subLtw(ket).join(', '), 'jenis anomali')
  if (jenis === 'non_bidang') return r('cek', subNb(ket).join(', '), 'jenis anomali')
  return r('belum', '', 'KETERANGAN tidak membahas jenis ini')
}

/** Nilai penanda anomali: terisi dan bukan "tidak"/"0"/dst. */
export const isYa = (v) => v != null && String(v).trim() !== '' && !/^(tidak|t|n|no|0|false|tidak ada)$/i.test(String(v).trim())
export const isNull = (v) => v == null || String(v).trim() === ''

/** Semua jenis anomali pada satu baris. `kolom` = { overlap_gap: 'OVERLAPGAP', ..., ket, sg }. */
export function kelasBaris(p, kolom) {
  const out = []
  const ket = kolom.ket ? p[kolom.ket] : ''
  const sg = kolom.sg ? p[kolom.sg] : ''
  JENIS.forEach(([j]) => { const c = kolom[j]; if (c && isYa(p[c])) out.push(kelasJenis(j, ket, sg)) })
  return out
}

/** Ringkasan tingkat bidang: cek > geser > cleansing > belum. */
export function ringkasBidang(list) {
  const ada = (k) => list.some((x) => x.kelas === k)
  if (ada('cek')) return 'cek'
  if (ada('geser')) return 'geser'
  if (ada('cleansing')) return 'cleansing'
  return list.length ? 'belum' : ''
}

export const ATURAN = [
  ['Overlap/Gap', 'Perlu dicek Kantah', 'KETERANGAN memuat overlap:manual, gap:manual, atau og:manual (cadangan: SUMBER_GEOM "manual (asli)")'],
  ['Overlap/Gap', 'Bisa diatasi cleansing', 'Hanya token overlap:otomatis / gap:otomatis (cadangan: SUMBER_GEOM "otomatis (cleansing)"). "tanpa label (cleansing)" bukan berarti bisa cleansing.'],
  ['Bidang Tidak Tepat/Shift', 'Sistematik (bisa digeser)', 'KETERANGAN memuat "sistematik"'],
  ['Bidang Tidak Tepat/Shift', 'Non-sistematik (perlu dicek Kantah)', 'KETERANGAN memuat "non-sistematik"'],
  ['Bentuk Seragam/Potong Tahu', 'Perlu dicek Kantah', 'Semua; token potong-tahu'],
  ['Luas Tidak Wajar', 'Perlu dicek Kantah', 'Semua; keterangan: luas terlalu kecil / luas-SHM / luas-pertanian'],
  ['Non Bidang', 'Perlu dicek Kantah', 'Semua; keterangan: jalan / sungai / rel KA; ditampilkan juga apakah ArcGIS menandai'],
  ['Luas Tidak Sesuai SU', 'Belum ada dasar klasifikasi', 'KETERANGAN tidak membahas jenis ini'],
  ['Di Luar ADM', 'Belum ada dasar klasifikasi', 'KETERANGAN tidak membahas jenis ini'],
]

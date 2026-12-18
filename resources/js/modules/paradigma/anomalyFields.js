// Kolom hasil analisis pada layer persil. Satu jenis anomali bisa punya beberapa nama kolom:
// nama penuh (GeoPackage) dan nama 10 karakter (Shapefile), mis. BIDTDKTEPAT dan BIDTDKTEPA.
// `nonTidak`: kolom berisi teks kondisi/jenis (bukan YA/TIDAK), jadi anomali = nilai apa pun selain TIDAK.
export const KOLOM_ANOMALI = [
  { key: 'BATAS_ADM', label: 'Batas administrasi', aliases: ['BATAS_ADM'] },
  { key: 'NON_BIDANG', label: 'Non-bidang', aliases: ['NON_BIDANG'] },
  { key: 'LUAS_SU', label: 'Luas SU', aliases: ['LUAS_SU'] },
  { key: 'LU_TDK_WAJ', label: 'Luas tidak wajar', aliases: ['LU_TDK_WAJ'] },
  { key: 'BIDTDKTEPAT', label: 'Bidang tidak tepat', aliases: ['BIDTDKTEPAT', 'BIDTDKTEPA'] },
  { key: 'LUASSERAGAM', label: 'Luas seragam', aliases: ['LUASSERAGAM', 'LUASSERAGA'] },
  { key: 'OVERLAP', label: 'Overlap', aliases: ['OVERLAP'] },
  { key: 'GAP', label: 'Gap', aliases: ['GAP'] },
  { key: 'OTHER', label: 'Lainnya (hole / sliver)', aliases: ['OTHER'], nonTidak: true },
  // Hasil mesin lama (V6) menyimpan overlap dan gap dalam satu kolom teks.
  { key: 'OVERLAPGAP', label: 'Overlap / gap', aliases: ['OVERLAPGAP'], nonTidak: true },
]

export const escapeHtml = (v) =>
  String(v ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')

/** Nilai pertama yang terisi dari daftar alias; cocok persis dulu, lalu tanpa membedakan huruf besar/kecil. */
export function nilaiField(props, aliases) {
  for (const alias of aliases) {
    if (alias in props) {
      const teks = String(props[alias] ?? '').trim()
      if (teks) return teks
    }
  }
  const entri = Object.entries(props)
  for (const alias of aliases) {
    const target = alias.toUpperCase()
    const cocok = entri.find(([k]) => k.toUpperCase() === target)
    if (cocok) {
      const teks = String(cocok[1] ?? '').trim()
      if (teks) return teks
    }
  }
  return ''
}

export function adalahAnomali(def, nilai) {
  const n = nilai.trim().toUpperCase()
  if (!n) return false
  return def.nonTidak ? n !== 'TIDAK' : n === 'YA'
}

export function adaAnomali(props) {
  return KOLOM_ANOMALI.some((def) => adalahAnomali(def, nilaiField(props, def.aliases)))
}

export function popupPersil(props) {
  const id = props.ID ?? props.ID_PERSIL ?? props.ID_PERSIL_1 ?? '—'
  const baris = KOLOM_ANOMALI.map((def) => {
    const nilai = nilaiField(props, def.aliases)
    if (!nilai) return ''
    const warna = adalahAnomali(def, nilai) ? '#be123c' : '#047857'
    return `<tr><td style="padding:1px 8px 1px 0">${def.label}</td><td style="font-weight:600;color:${warna}">${escapeHtml(nilai)}</td></tr>`
  }).join('')
  return `<div style="font-size:12px"><strong>${escapeHtml(id)}</strong><table style="margin-top:4px">${baris}</table></div>`
}

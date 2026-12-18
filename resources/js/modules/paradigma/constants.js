export const PARADIGMA_PATH = '/admin/paradigma'

export const CHECKS = [
  { code: 'overlap', label: 'Overlap', short: 'OV', description: 'Bidang yang saling tumpang tindih dengan bidang lain.', color: '#e11d48' },
  { code: 'gap', label: 'Gap', short: 'GAP', description: 'Celah antar bidang tanah dalam satu blok.', color: '#db2777' },
  { code: 'other', label: 'Lainnya (Other)', short: 'OTH', description: 'Anomali geometri lain: lubang (hole) dan sliver.', color: '#ea580c' },
  { code: 'adm', label: 'Batas Administrasi', short: 'ADM', description: 'Bidang yang berada di luar batas kecamatan/desa.', color: '#7c3aed' },
  { code: 'nb', label: 'Non-Bidang', short: 'NB', description: 'Bidang yang tumpang tindih dengan jalan, sungai, atau kawasan hutan.', color: '#0891b2' },
  { code: 'tt', label: 'Bidang Tidak Tepat', short: 'TT', description: 'Bidang dengan geometri yang tidak konsisten terhadap referensi ICP.', color: '#d97706' },
  { code: 'su', label: 'Luas Tidak Sesuai SU', short: 'SU', description: 'Selisih luas geometri terhadap luas Surat Ukur.', color: '#2563eb' },
  { code: 'ls', label: 'Luas Seragam', short: 'LS', description: 'Blok dengan pola luas bidang yang mencurigakan.', color: '#059669' },
  { code: 'kl', label: 'Luas Tidak Wajar', short: 'KL', description: 'Luas bidang yang tidak wajar terhadap tipe hak dan tutupan lahan.', color: '#65a30d' },
]

// Kode "og" (Overlap / Gap gabungan) adalah kode lama mesin V6. Tidak lagi bisa dipilih, tetapi job lama
// masih menyimpannya di selected_checks dan summary, jadi tetap dikenali untuk chip dan kartu ringkasan.
const CHECK_OG_LAMA = { code: 'og', label: 'Overlap / Gap', short: 'OG', description: 'Overlap dan gap (kode lama).', color: '#e11d48' }

const KARTU_PISAH = CHECKS.filter((c) => ['overlap', 'gap', 'other'].includes(c.code))
const KARTU_LAIN = CHECKS.filter((c) => !['overlap', 'gap', 'other'].includes(c.code))

/** Ambil ringkasan satu kartu dari summary engine; null bila tidak ada. */
export function ambilRingkasan(summary, kode) {
  const v = summary?.[kode]
  return v && typeof v === 'object' && 'anomali' in v ? v : null
}

export const SUMMARY_CARDS = CHECKS

/** Kartu untuk satu job: overlap/gap/other bila ada di summary; job lama yang hanya punya "og" memakai kartu gabungan. */
export function kartuRingkasan(summary) {
  const ada = (kode) => Boolean(ambilRingkasan(summary, kode))
  if (KARTU_PISAH.some((k) => ada(k.code)) || !ada('og')) return SUMMARY_CARDS
  return [CHECK_OG_LAMA, ...KARTU_LAIN]
}

export const CHECK_BY_CODE = Object.fromEntries([...CHECKS, CHECK_OG_LAMA].map((c) => [c.code, c]))

export const LAYER_ROLES = [
  {
    key: 'persil', label: 'Persil', description: 'Layer bidang tanah utama.', geometry: 'Polygon / MultiPolygon',
    fieldRoles: [
      { key: 'id_persil', label: 'ID Persil', required: true, aliases: ['ID', 'ID_PERSIL', 'ID_BIDANG'] },
      { key: 'nib', label: 'NIB', required: false, aliases: ['NIB'] },
      { key: 'desa', label: 'Desa / Kelurahan', required: false, aliases: ['DESA', 'KELURAHAN'] },
      { key: 'kecamatan', label: 'Kecamatan', required: false, aliases: ['KECAMATAN'] },
      { key: 'tipe_hak', label: 'Tipe Hak', required: false, aliases: ['TIPEHAK', 'TIPE_HAK'] },
      { key: 'luas_su_input', label: 'Luas SU', required: false, aliases: ['LUASTERTUL', 'LUAS_SU'] },
      { key: 'keterangan', label: 'Keterangan', required: false, aliases: ['KETERANGAN'] },
      { key: 'acc_foto', label: 'Akurasi Foto', required: false, aliases: ['acc_foto', 'ACC_FOTO'] },
    ],
  },
  {
    key: 'batas_administrasi', label: 'Batas Administrasi', description: 'Batas kecamatan dan desa/kelurahan.', geometry: 'Polygon / MultiPolygon',
    fieldRoles: [
      { key: 'kecamatan', label: 'Field Kecamatan', required: true, aliases: ['WADMKC', 'KECAMATAN', 'NAMKEC'] },
      { key: 'desa', label: 'Field Desa / Kelurahan', required: true, aliases: ['WADMKD', 'KELURAHAN', 'DESA'] },
    ],
  },
  {
    key: 'tutupan_lahan', label: 'Tutupan Lahan Utama', description: 'Tutupan lahan polygon utama (jalan, sungai, dll).', geometry: 'Polygon / MultiPolygon',
    fieldRoles: [{ key: 'kategori', label: 'Field Kategori', required: true, aliases: ['REMARK'] }],
  },
  {
    key: 'tutupan_lahan_sekunder', label: 'Tutupan Lahan Sekunder', description: 'Tutupan lahan polygon sekunder (opsional).', geometry: 'Polygon / MultiPolygon',
    fieldRoles: [{ key: 'kategori', label: 'Field Kategori', required: true, aliases: ['REMARK'] }],
  },
  {
    key: 'tutupan_lahan_sekunder_polyline', label: 'Tutupan Lahan Sekunder (Garis)', description: 'Tutupan lahan berupa garis (opsional).', geometry: 'LineString / MultiLineString',
    fieldRoles: [{ key: 'kategori', label: 'Field Kategori', required: true, aliases: ['REMARK'] }],
  },
  { key: 'kawasan_hutan', label: 'Kawasan Hutan', description: 'Batas kawasan hutan.', geometry: 'Polygon / MultiPolygon', fieldRoles: [] },
  { key: 'indikasi_batas', label: 'Indikasi Batas Persil', description: 'Garis referensi untuk analisis ICP Bidang Tidak Tepat.', geometry: 'LineString / MultiLineString', fieldRoles: [] },
  {
    key: 'grid_acc_foto', label: 'Grid Akurasi Foto', description: 'Grid akurasi foto (opsional, hanya jika fitur akurasi diaktifkan).', geometry: 'Polygon / MultiPolygon',
    fieldRoles: [{ key: 'akurasi', label: 'Field Akurasi', required: true, aliases: ['akurasi', 'AKURASI'] }],
  },
]

export const ROLE_BY_KEY = Object.fromEntries(LAYER_ROLES.map((r) => [r.key, r]))

// Kata kunci nama layer -> role. Urutan penting: yang lebih spesifik lebih dulu.
const POLA_ROLE = [
  ['tutupan_lahan_sekunder_polyline', ['tutupan_lahan_sekunder_polyline', 'tutupan_sekunder_polyline', 'tutupan_sekunder_garis', 'sekunder_polyline', 'sekunder_garis']],
  ['tutupan_lahan_sekunder', ['tutupan_lahan_sekunder', 'tutupan_sekunder', 'sekunder']],
  ['grid_acc_foto', ['grid_acc_foto', 'acc_foto', 'akurasi_foto', 'grid_akurasi', 'grid_foto']],
  ['indikasi_batas', ['indikasi_batas', 'indikasi']],
  ['kawasan_hutan', ['kawasan_hutan', 'hutan']],
  ['batas_administrasi', ['batas_administrasi', 'batas_adm', 'administrasi']],
  ['tutupan_lahan', ['tutupan_lahan', 'tutupan', 'landcover', 'land_cover']],
  ['persil', ['persil', 'bidang_tanah', 'bidang']],
]

/**
 * Tebak role setiap layer dari namanya. Mengembalikan { idLayer: roleKey }; layer tanpa kecocokan tidak
 * dimasukkan. Satu role hanya dipakai satu layer (kecocokan pertama menang), dan role yang sudah ada di
 * `sudahDipakai` tidak ditebak lagi.
 */
export function suggestLayerRoles(layers, sudahDipakai = []) {
  const dipakai = new Set(sudahDipakai)
  const hasil = {}
  for (const layer of layers ?? []) {
    if (layer.role) continue
    const nama = String(layer.name ?? '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '')
    if (!nama) continue
    const cocok = POLA_ROLE.find(([role, kata]) => !dipakai.has(role) && kata.some((k) => nama === k || nama.includes(k)))
    if (cocok) {
      hasil[layer.id] = cocok[0]
      dipakai.add(cocok[0])
    }
  }
  return hasil
}

/**
 * Usulkan mapping field untuk satu role layer dengan mencocokkan nama field sumber terhadap alias yang
 * dikenal plugin (tidak peka huruf besar/kecil). Field yang tidak cocok dibiarkan kosong agar dipilih manual.
 */
export function suggestFieldMapping(roleKey, fields) {
  const role = roleKey ? ROLE_BY_KEY[roleKey] : undefined
  if (!role || role.fieldRoles.length === 0) return {}

  const byName = new Map()
  for (const f of fields ?? []) {
    if (!f?.name) continue
    const kunci = f.name.trim().toUpperCase()
    if (!byName.has(kunci)) byName.set(kunci, f.name)
  }

  const mapping = {}
  for (const fr of role.fieldRoles) {
    for (const alias of fr.aliases ?? []) {
      const cocok = byName.get(alias.trim().toUpperCase())
      if (cocok) {
        mapping[fr.key] = cocok
        break
      }
    }
  }
  return mapping
}

export const JOB_STATUS_LABEL = {
  draft: 'Draft',
  queued: 'Dalam antrean',
  validating: 'Validasi',
  preprocessing: 'Preprocessing',
  gate0_review: 'Review Gate 0',
  queued_analysis: 'Menunggu analisis',
  running: 'Analisis berjalan',
  finalizing: 'Finalisasi',
  completed: 'Selesai',
  failed: 'Gagal',
  cancelled: 'Dibatalkan',
}

export const ACTIVE_STATUSES = new Set([
  'queued', 'validating', 'preprocessing', 'gate0_review', 'queued_analysis', 'running', 'finalizing',
])

export const JOB_STATUS_STYLE = {
  draft: 'bg-slate-100 text-slate-700',
  queued: 'bg-blue-100 text-blue-700',
  validating: 'bg-blue-100 text-blue-700',
  preprocessing: 'bg-blue-100 text-blue-700',
  gate0_review: 'bg-amber-100 text-amber-700',
  queued_analysis: 'bg-blue-100 text-blue-700',
  running: 'bg-blue-100 text-blue-700',
  finalizing: 'bg-blue-100 text-blue-700',
  completed: 'bg-emerald-100 text-emerald-700',
  failed: 'bg-red-100 text-red-700',
  cancelled: 'bg-slate-100 text-slate-600',
}

export const DATASET_STATUS_STYLE = {
  uploaded: 'bg-slate-100 text-slate-700',
  inspecting: 'bg-blue-100 text-blue-700',
  ready: 'bg-emerald-100 text-emerald-700',
  failed: 'bg-red-100 text-red-700',
}
export const PARADIGMA_PATH = '/admin/paradigma'

export const CHECKS = [
  { code: 'og', label: 'Overlap / Gap', short: 'OG', description: 'Deteksi tumpang tindih dan celah antar bidang tanah.', color: '#e11d48' },
  { code: 'adm', label: 'Batas Administrasi', short: 'ADM', description: 'Bidang yang berada di luar batas kecamatan/desa.', color: '#7c3aed' },
  { code: 'nb', label: 'Non-Bidang', short: 'NB', description: 'Bidang yang tumpang tindih dengan jalan, sungai, atau kawasan hutan.', color: '#0891b2' },
  { code: 'tt', label: 'Bidang Tidak Tepat', short: 'TT', description: 'Bidang dengan geometri yang tidak konsisten terhadap referensi ICP.', color: '#d97706' },
  { code: 'su', label: 'Luas Tidak Sesuai SU', short: 'SU', description: 'Selisih luas geometri terhadap luas Surat Ukur.', color: '#2563eb' },
  { code: 'ls', label: 'Luas Seragam', short: 'LS', description: 'Blok dengan pola luas bidang yang mencurigakan.', color: '#059669' },
  { code: 'kl', label: 'Luas Tidak Wajar', short: 'KL', description: 'Luas bidang yang tidak wajar terhadap tipe hak dan tutupan lahan.', color: '#65a30d' },
]

// Kartu "Ringkasan anomali" di halaman detail job. Terpisah dari CHECKS (yang dikirim ke mesin sebagai
// selected_checks) supaya kontrak dengan paradigma-api tidak berubah: mesin yang sudah diperbarui melaporkan
// Overlap, Gap, dan Lainnya (Other) sebagai tiga ringkasan sendiri-sendiri, sedangkan mesin lama hanya
// melaporkan satu ringkasan gabungan "og".
const KARTU_OG = { code: 'og', label: 'Overlap / Gap', short: 'OG', color: '#e11d48' }
const KARTU_PISAH = [
  { code: 'ov', label: 'Overlap', short: 'OV', color: '#e11d48' },
  { code: 'gap', label: 'Gap', short: 'GAP', color: '#db2777' },
  { code: 'oth', label: 'Lainnya (Other)', short: 'OTH', color: '#ea580c' },
]
const KARTU_LAIN = CHECKS.filter((c) => c.code !== 'og')

export const SUMMARY_CARDS = [...KARTU_PISAH, ...KARTU_LAIN]

/** Daftar kartu yang dipakai untuk satu job: ov/gap/oth bila ada di summary, kalau tidak jatuh ke "og" gabungan. */
export function kartuRingkasan(summary) {
  const ada = (kode) => summary?.[kode] && typeof summary[kode] === 'object' && 'anomali' in summary[kode]
  if (KARTU_PISAH.some((k) => ada(k.code)) || !ada('og')) return SUMMARY_CARDS
  return [KARTU_OG, ...KARTU_LAIN]
}

export const CHECK_BY_CODE = Object.fromEntries([...CHECKS, ...KARTU_PISAH].map((c) => [c.code, c]))

export const LAYER_ROLES = [
  {
    key: 'persil', label: 'Persil', description: 'Layer bidang tanah utama.', geometry: 'Polygon / MultiPolygon',
    fieldRoles: [
      { key: 'id_persil', label: 'ID Persil', required: true },
      { key: 'nib', label: 'NIB', required: false },
      { key: 'desa', label: 'Desa / Kelurahan', required: false },
      { key: 'kecamatan', label: 'Kecamatan', required: false },
      { key: 'tipe_hak', label: 'Tipe Hak', required: false },
      { key: 'luas_su_input', label: 'Luas SU', required: false },
      { key: 'keterangan', label: 'Keterangan', required: false },
      { key: 'acc_foto', label: 'Akurasi Foto', required: false },
    ],
  },
  {
    key: 'batas_administrasi', label: 'Batas Administrasi', description: 'Batas kecamatan dan desa/kelurahan.', geometry: 'Polygon / MultiPolygon',
    fieldRoles: [
      { key: 'kecamatan', label: 'Field Kecamatan', required: true },
      { key: 'desa', label: 'Field Desa / Kelurahan', required: true },
    ],
  },
  {
    key: 'tutupan_lahan', label: 'Tutupan Lahan Utama', description: 'Tutupan lahan polygon utama (jalan, sungai, dll).', geometry: 'Polygon / MultiPolygon',
    fieldRoles: [{ key: 'kategori', label: 'Field Kategori', required: true }],
  },
  {
    key: 'tutupan_lahan_sekunder', label: 'Tutupan Lahan Sekunder', description: 'Tutupan lahan polygon sekunder (opsional).', geometry: 'Polygon / MultiPolygon',
    fieldRoles: [{ key: 'kategori', label: 'Field Kategori', required: true }],
  },
  {
    key: 'tutupan_lahan_sekunder_polyline', label: 'Tutupan Lahan Sekunder (Polyline)', description: 'Tutupan lahan berupa garis (opsional).', geometry: 'LineString / MultiLineString',
    fieldRoles: [{ key: 'kategori', label: 'Field Kategori', required: true }],
  },
  { key: 'kawasan_hutan', label: 'Kawasan Hutan', description: 'Batas kawasan hutan.', geometry: 'Polygon / MultiPolygon', fieldRoles: [] },
  { key: 'indikasi_batas', label: 'Indikasi Batas', description: 'Garis referensi untuk analisis ICP Bidang Tidak Tepat.', geometry: 'LineString / MultiLineString', fieldRoles: [] },
  {
    key: 'grid_acc_foto', label: 'Grid Akurasi Foto', description: 'Grid akurasi foto (opsional, hanya jika fitur akurasi diaktifkan).', geometry: 'Polygon / MultiPolygon',
    fieldRoles: [{ key: 'akurasi', label: 'Field Akurasi', required: true }],
  },
]

export const ROLE_BY_KEY = Object.fromEntries(LAYER_ROLES.map((r) => [r.key, r]))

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

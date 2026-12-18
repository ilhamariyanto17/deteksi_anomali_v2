export function formatBytes(bytes) {
  if (!bytes) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB']
  const exp = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1)
  return `${(bytes / 1024 ** exp).toFixed(exp === 0 ? 0 : 1)} ${units[exp]}`
}

export function formatTanggal(value) {
  if (!value) return '—'
  return new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))
}

export const angka = (n) => Number(n || 0).toLocaleString('id-ID')

export function asNumber(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value : Number(value) || 0
}

/** Ambil pesan yang bisa dibaca dari error axios (FastAPI: {detail}, Laravel: {message}). */
export function pesanError(err, fallback = 'Permintaan gagal.') {
  const data = err?.response?.data
  const detail = data?.detail
  if (typeof detail === 'string') return detail
  if (Array.isArray(detail)) {
    return detail.map((d) => d?.msg || JSON.stringify(d)).join('; ')
  }
  if (typeof data?.message === 'string' && data.message) return data.message
  if (err?.code === 'ECONNABORTED') return 'Permintaan melewati batas waktu.'
  return err?.message || fallback
}

/**
 * Hitung ringkasan Overlap, Gap, dan Lainnya (Other) per persil dari GeoJSON layer `persil` hasil job.
 * Dipakai bila summary dari mesin belum memuat ov/gap/oth. Kolom GeoPackage: OVERLAP, GAP (YA/TIDAK)
 * dan OTHER (TIDAK atau nama jenisnya, mis. hole/sliver); nilai kosong dihitung "Kosong".
 */
export function hitungOvGapOth(geojson) {
  const fitur = Array.isArray(geojson?.features) ? geojson.features : []
  const awal = () => ({ anomali: 0, ya: 0, tidak: 0, kosong: 0 })
  const hasil = { overlap: awal(), gap: awal(), other: awal() }
  const kolom = { overlap: 'OVERLAP', gap: 'GAP', other: 'OTHER' }
  for (const f of fitur) {
    const props = {}
    for (const [k, v] of Object.entries(f?.properties ?? {})) props[k.toUpperCase()] = v
    for (const kode of Object.keys(kolom)) {
      const nilai = String(props[kolom[kode]] ?? '').trim().toUpperCase()
      const h = hasil[kode]
      if (!nilai || nilai === 'NULL' || nilai === 'NONE') h.kosong += 1
      else if (nilai === 'TIDAK') h.tidak += 1
      else if (kode === 'other' || nilai === 'YA') { h.ya += 1; h.anomali += 1 }
      else h.tidak += 1
    }
  }
  return hasil
}

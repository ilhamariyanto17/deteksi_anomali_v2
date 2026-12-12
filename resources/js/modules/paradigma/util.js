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

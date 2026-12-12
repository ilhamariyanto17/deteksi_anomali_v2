export function formatNumber(n) {
  if (n === null || n === undefined) return '-'
  return new Intl.NumberFormat('id-ID').format(n)
}

export function formatPercent(n, digits = 2) {
  if (n === null || n === undefined) return '-'
  return `${Number(n).toFixed(digits).replace('.', ',')}%`
}

export function formatArea(n) {
  if (n === null || n === undefined) return '-'
  return `${formatNumber(n)} m\u00B2`
}

export function formatDate(dateStr) {
  if (!dateStr) return '-'
  const d = new Date(dateStr)
  if (Number.isNaN(d.getTime())) return dateStr
  return new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: 'long', year: 'numeric' }).format(d)
}

export const TINGKAT_COLOR = {
  tinggi: { bg: 'bg-red-100', text: 'text-red-700', dot: 'bg-red-600' },
  sedang: { bg: 'bg-amber-100', text: 'text-amber-700', dot: 'bg-amber-500' },
  rendah: { bg: 'bg-emerald-100', text: 'text-emerald-700', dot: 'bg-emerald-600' },
  tidak_ada: { bg: 'bg-slate-100', text: 'text-slate-600', dot: 'bg-slate-400' },
}

export const STATUS_COLOR = {
  detected: { bg: 'bg-red-100', text: 'text-red-700' },
  verified: { bg: 'bg-amber-100', text: 'text-amber-700' },
  assigned: { bg: 'bg-blue-100', text: 'text-blue-700' },
  corrected: { bg: 'bg-purple-100', text: 'text-purple-700' },
  approved: { bg: 'bg-emerald-100', text: 'text-emerald-700' },
}

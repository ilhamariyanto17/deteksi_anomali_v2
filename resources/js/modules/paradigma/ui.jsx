import { AlertTriangle, CheckCircle2, Inbox, Loader2, X } from 'lucide-react'
import { DATASET_STATUS_STYLE, JOB_STATUS_LABEL, JOB_STATUS_STYLE } from './constants.js'

// ---------- Gaya dasar (selaras dengan halaman admin lain: navy/blue/slate) ----------
const BTN_BASE =
  'inline-flex items-center justify-center gap-2 rounded-lg text-sm font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed'
const BTN_KIND = {
  primary: 'bg-blue-600 text-white hover:bg-blue-700',
  secondary: 'bg-slate-800 text-white hover:bg-slate-900',
  ghost: 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50',
  danger: 'bg-red-600 text-white hover:bg-red-700',
  dangerGhost: 'text-red-600 hover:bg-red-50',
}

export function Button({ kind = 'primary', small = false, className = '', type = 'button', ...props }) {
  return (
    <button
      type={type}
      className={`${BTN_BASE} ${small ? 'px-2.5 py-1.5 text-xs' : 'px-4 py-2'} ${BTN_KIND[kind]} ${className}`}
      {...props}
    />
  )
}

export const INPUT_CLASS =
  'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30 disabled:bg-slate-50 disabled:text-slate-500'

// ---------- Tata letak ----------
export function PageHeader({ eyebrow, title, description, actions }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div className="min-w-0">
        {eyebrow && <p className="text-[11px] font-semibold uppercase tracking-wider text-blue-600">{eyebrow}</p>}
        <h1 className="text-xl font-bold text-slate-900 break-words">{title}</h1>
        {description && <p className="mt-1 text-sm text-slate-500">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}

export function Panel({ title, description, aside, children, className = '' }) {
  return (
    <section className={`rounded-2xl border border-slate-200 bg-white p-6 shadow-[0_4px_20px_-8px_rgba(15,23,42,0.12)] ${className}`}>
      {(title || aside) && (
        <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
          <div>
            {title && <h2 className="text-[17px] font-bold text-slate-900">{title}</h2>}
            {description && <p className="mt-0.5 text-sm text-slate-500">{description}</p>}
          </div>
          {aside}
        </div>
      )}
      {children}
    </section>
  )
}

export function Stat({ label, value, tone }) {
  const color = { danger: 'text-red-600', success: 'text-emerald-600', warning: 'text-amber-600' }[tone] || 'text-slate-900'
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
      <p className="text-xs text-slate-500">{label}</p>
      <div className={`mt-0.5 text-lg font-bold ${color}`}>{value}</div>
    </div>
  )
}

export function Counter({ children }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">
      {children}
    </span>
  )
}

// ---------- Status & umpan balik ----------
export function Spinner({ label }) {
  return (
    <div className="flex items-center justify-center gap-2 py-8 text-sm text-slate-500">
      <Loader2 className="animate-spin" size={20} />
      {label && <span>{label}</span>}
    </div>
  )
}

export function JobStatusBadge({ status }) {
  return (
    <span className={`inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${JOB_STATUS_STYLE[status] || 'bg-slate-100 text-slate-700'}`}>
      {JOB_STATUS_LABEL[status] ?? status}
    </span>
  )
}

export function DatasetStatusBadge({ status }) {
  return (
    <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${DATASET_STATUS_STYLE[status] || 'bg-slate-100 text-slate-700'}`}>
      {status}
    </span>
  )
}

export function Badge({ tone = 'slate', children }) {
  const style = {
    slate: 'bg-slate-100 text-slate-700',
    blue: 'bg-blue-100 text-blue-700',
    green: 'bg-emerald-100 text-emerald-700',
    red: 'bg-red-100 text-red-700',
    amber: 'bg-amber-100 text-amber-700',
  }[tone]
  return <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${style}`}>{children}</span>
}

export function ProgressBar({ value }) {
  const persen = Math.max(0, Math.min(100, Math.round((value || 0) * 100)))
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100" aria-label={`Progres ${persen}%`}>
      <div className="h-full rounded-full bg-blue-600 transition-all" style={{ width: `${persen}%` }} />
    </div>
  )
}

export function ErrorBanner({ message, children }) {
  if (!message && !children) return null
  return (
    <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700" role="alert">
      <AlertTriangle size={18} className="mt-0.5 shrink-0" />
      <div className="min-w-0 break-words">{children || message}</div>
    </div>
  )
}

export function Notice({ tone = 'success', children }) {
  if (!children) return null
  const style = {
    success: 'border-emerald-200 bg-emerald-50 text-emerald-700',
    warning: 'border-amber-200 bg-amber-50 text-amber-800',
    info: 'border-blue-200 bg-blue-50 text-blue-800',
  }[tone]
  const Icon = tone === 'success' ? CheckCircle2 : AlertTriangle
  return (
    <div className={`flex items-start gap-2 rounded-lg border px-3 py-2.5 text-sm ${style}`} role="status">
      <Icon size={18} className="mt-0.5 shrink-0" />
      <div className="min-w-0">{children}</div>
    </div>
  )
}

export function EmptyState({ title, description, action }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-slate-300 bg-white px-6 py-10 text-center">
      <div className="flex h-11 w-11 items-center justify-center rounded-full bg-slate-100 text-slate-400">
        <Inbox size={22} />
      </div>
      <h3 className="text-sm font-semibold text-slate-800">{title}</h3>
      {description && <p className="max-w-md text-sm text-slate-500">{description}</p>}
      {action}
    </div>
  )
}

// ---------- Form ----------
export function Field({ label, hint, required, children }) {
  return (
    <label className="block">
      <span className="mb-1 flex items-center gap-1.5 text-sm font-medium text-slate-700">
        {label}
        {required && <em className="text-[10px] font-semibold not-italic text-red-500">wajib</em>}
      </span>
      {children}
      {hint && <span className="mt-1 block text-xs text-slate-500">{hint}</span>}
    </label>
  )
}

export function Modal({ title, children, onClose, footer }) {
  return (
    <div
      className="fixed inset-0 z-[2000] flex items-center justify-center bg-slate-900/50 p-4"
      role="presentation"
      onMouseDown={onClose}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-lg flex-col rounded-xl bg-white shadow-xl"
        role="dialog"
        aria-modal="true"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
          <h2 className="text-base font-semibold text-slate-900">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Tutup" className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
            <X size={18} />
          </button>
        </div>
        <div className="overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="flex justify-end gap-2 border-t border-slate-200 px-5 py-3">{footer}</div>}
      </div>
    </div>
  )
}

export function ChipList({ children }) {
  return <div className="flex flex-wrap gap-1">{children}</div>
}

export function Chip({ children }) {
  return <span className="inline-flex rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-600">{children}</span>
}

export function CheckCode({ check }) {
  return (
    <span
      className="inline-flex h-6 min-w-[2.25rem] shrink-0 items-center justify-center rounded-md px-2 text-[11px] font-bold tracking-wide text-white"
      style={{ background: check.color }}
    >
      {check.short}
    </span>
  )
}

export const TABLE_WRAP = 'overflow-x-auto'
export const TH = 'whitespace-nowrap px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-slate-500'
export const TD = 'px-3 py-2.5 align-middle text-sm text-slate-700'

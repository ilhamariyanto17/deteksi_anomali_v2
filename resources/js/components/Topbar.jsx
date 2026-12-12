import { Search, RotateCcw } from 'lucide-react'

export default function Topbar({
  title, subtitle, showFilters = true, search, onSearchChange, searchPlaceholder = 'Cari NIB / Nama Pemilik',
  // Dropdown "Project" interaktif — dipakai Dashboard admin supaya ringkasan
  // beranda bisa dipersempit ke satu project (dataset) milik kantah user.
  // { options: [{ value, label }], value, onChange, loading? }. Kalau tidak
  // dikirim (halaman lain yang masih pakai Topbar apa adanya), fallback ke
  // dropdown wilayah statis lama supaya tidak mengubah tampilan halaman itu.
  projectFilter,
  // Dropdown "Sumber data" (Data Cleansing / Data Sebelum Cleansing) — ditampilkan di samping
  // dropdown project. { options: [{ value, label }], value, onChange }. Opsional.
  sumberFilter,
}) {
  return (
    <header className="sticky top-0 z-[900] bg-white border-b border-slate-200 px-4 sm:px-6 py-3 flex flex-wrap items-center gap-3 justify-between">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold text-slate-900 leading-tight">{title}</h1>
        {subtitle && <p className="text-xs text-slate-500">{subtitle}</p>}
      </div>

      {showFilters && (
        <div className="flex flex-wrap items-center gap-2">
          {sumberFilter && (
            <select
              aria-label="Sumber data"
              className="text-sm border border-slate-300 rounded-lg px-3 py-2 bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/40 max-w-[220px]"
              value={sumberFilter.value}
              onChange={(e) => sumberFilter.onChange?.(e.target.value)}
            >
              {(sumberFilter.options ?? []).map((opt) => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
          )}
          {projectFilter ? (
            <select
              className="text-sm border border-slate-300 rounded-lg px-3 py-2 bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/40 disabled:opacity-60 disabled:cursor-wait max-w-[220px]"
              value={projectFilter.value ?? ''}
              onChange={(e) => projectFilter.onChange?.(e.target.value)}
              disabled={projectFilter.loading}
            >
              <option value="">{projectFilter.loading ? 'Memuat project…' : 'Semua Project'}</option>
              {(projectFilter.options ?? []).map((opt) => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
          ) : (
            <select className="text-sm border border-slate-300 rounded-lg px-3 py-2 bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/40">
              <option>Kab. Sleman</option>
            </select>
          )}
          {onSearchChange && (
            <div className="relative">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                value={search}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder={searchPlaceholder}
                className="text-sm border border-slate-300 rounded-lg pl-9 pr-3 py-2 w-56 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
              />
            </div>
          )}

          <button
            className="flex items-center gap-1.5 text-sm border border-slate-300 rounded-lg px-3 py-2 text-slate-600 hover:bg-slate-50"
            onClick={projectFilter ? () => projectFilter.onChange?.('') : undefined}
          >
            <RotateCcw size={15} /> Reset
          </button>
        </div>
      )}
    </header>
  )
}
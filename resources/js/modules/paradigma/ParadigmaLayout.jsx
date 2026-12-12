import { Link, Outlet, useLocation } from 'react-router-dom'
import { FolderKanban, ListChecks, SlidersHorizontal } from 'lucide-react'
import Topbar from '../../components/Topbar.jsx'
import { PARADIGMA_PATH } from './constants.js'

const TABS = [
  { to: PARADIGMA_PATH, label: 'Proyek', icon: FolderKanban, match: (p) => p === PARADIGMA_PATH || p.startsWith(`${PARADIGMA_PATH}/proyek`) || p.startsWith(`${PARADIGMA_PATH}/dataset`) },
  { to: `${PARADIGMA_PATH}/job`, label: 'Job', icon: ListChecks, match: (p) => p.startsWith(`${PARADIGMA_PATH}/job`) },
  { to: `${PARADIGMA_PATH}/konfigurasi`, label: 'Konfigurasi', icon: SlidersHorizontal, match: (p) => p.startsWith(`${PARADIGMA_PATH}/konfigurasi`) },
]

/**
 * Kerangka menu PARADIGM-A: tab Proyek / Job / Konfigurasi di atas konten halaman.
 * Aksesnya dibatasi di routes.jsx (RoleRoute type=operator + admin) dan di backend
 * (middleware user.type:operator pada /api/paradigma/*).
 */
export default function ParadigmaLayout() {
  const { pathname } = useLocation()
  // Sama seperti halaman admin lain: <Topbar> (judul, sticky) lalu <main> dengan padding standar.
  return (
    <>
      <Topbar
        title="PARADIGM-A"
        subtitle="Deteksi anomali persil: unggah dataset, Gate 0, analisis, dan unduh hasil"
        showFilters={false}
      />
      <main className="flex-1 space-y-5 p-4 sm:p-6">
        <nav className="flex gap-1 border-b border-slate-200" aria-label="Menu PARADIGM-A">
          {TABS.map(({ to, label, icon: Icon, match }) => {
            const aktif = match(pathname)
            return (
              <Link
                key={to}
                to={to}
                className={`-mb-px inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition-colors ${
                  aktif ? 'border-blue-600 text-blue-700' : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                <Icon size={16} />
                {label}
              </Link>
            )
          })}
        </nav>

        <Outlet />
      </main>
    </>
  )
}

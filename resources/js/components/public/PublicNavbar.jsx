import { useState } from 'react'
import { Link, NavLink, useNavigate } from 'react-router-dom'
import { ChevronDown, UserCircle2, Menu, X, LogOut, LayoutDashboard } from 'lucide-react'
import { useAuth } from '../../auth/AuthContext.jsx'

const NAV_LINKS = [
  { to: '/', label: 'Beranda', end: true },
  // { to: '/deteksi-anomali', label: 'Deteksi Anomali' },
  // { to: '/peta-anomali', label: 'Peta Anomali' },
  { to: '/laporan', label: 'Laporan' },
]

const INFORMASI_LINKS = [
  { to: '/informasi/panduan', label: 'Panduan Penggunaan' },
  { to: '/informasi/kebijakan-data', label: 'Kebijakan Data' },
  { to: '/informasi/faq', label: 'FAQ' },
  { to: '/informasi/kontak', label: 'Kontak' },
  { to: '/informasi/tentang', label: 'Tentang Sistem' },
]

function DropdownNavItem({ label, items }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="relative" onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}>
      <button className="flex items-center gap-1 text-sm font-medium text-slate-600 hover:text-blue-700 pb-1">
        {label} <ChevronDown size={14} />
      </button>
      {open && (
        <div className="absolute top-full right-0 pt-2 w-56">
          <div className="bg-white rounded-xl shadow-lg border border-slate-200 py-2">
            {items.map((l) => (
              <Link key={l.label} to={l.to} className="block px-4 py-2 text-sm text-slate-600 hover:bg-slate-50 hover:text-blue-700">
                {l.label}
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

export default function PublicNavbar() {
  const [mobileOpen, setMobileOpen] = useState(false)
  const { isAuthenticated, logout } = useAuth()
  const navigate = useNavigate()

  return (
    <header className="sticky top-0 z-[1000] bg-white border-b border-slate-200">
      <div className="max-w-[1600px] mx-auto px-6 lg:px-10 h-[68px] flex items-center justify-between gap-4">
        <Link to="/" className="flex items-center gap-3 shrink-0">
          <img src="/logo-bpn.png" alt="Logo Kementerian ATR/BPN" className="w-11 h-11 object-contain" />
          <div className="leading-tight">
            <p className="font-extrabold text-navy-900 text-sm sm:text-base tracking-tight">KEMENTERIAN ATR/BPN</p>
            <p className="text-[11px] text-blue-600 font-medium">Melayani, Profesional, Terpercaya</p>
          </div>
        </Link>

        <nav className="hidden lg:flex items-center gap-7">
          {NAV_LINKS.map((l) => (
            <NavLink
              key={l.to}
              to={l.to}
              end={l.end}
              className={({ isActive }) =>
                `text-sm font-medium pb-1 border-b-2 transition-colors ${
                  isActive ? 'text-blue-700 border-blue-600' : 'text-slate-600 border-transparent hover:text-blue-700'
                }`
              }
            >
              {l.label}
            </NavLink>
          ))}

          <DropdownNavItem label="Informasi" items={INFORMASI_LINKS} />
        </nav>

        <div className="hidden lg:flex items-center gap-3 shrink-0">
          {isAuthenticated ? (
            <div className="flex items-center gap-2">
              <button
                onClick={() => navigate('/admin')}
                className="flex items-center gap-2 text-sm font-medium text-navy-900 bg-slate-100 hover:bg-slate-200 px-4 py-2 rounded-lg"
              >
                <LayoutDashboard size={16} /> Dashboard
              </button>
              <button
                onClick={() => { logout(); navigate('/') }}
                title="Keluar"
                className="flex items-center justify-center w-9 h-9 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <LogOut size={16} />
              </button>
            </div>
          ) : (
            <Link to="/login" className="flex items-center gap-2 text-sm font-semibold text-white bg-navy-900 hover:bg-navy-800 px-5 py-2.5 rounded-lg">
              <UserCircle2 size={17} /> Masuk
            </Link>
          )}
        </div>

        <button className="lg:hidden text-slate-600" onClick={() => setMobileOpen((s) => !s)}>
          {mobileOpen ? <X size={22} /> : <Menu size={22} />}
        </button>
      </div>

      {mobileOpen && (
        <div className="lg:hidden border-t border-slate-200 px-4 py-3 space-y-1 bg-white max-h-[70vh] overflow-y-auto">
          {[...NAV_LINKS, ...INFORMASI_LINKS].map((l) => (
            <Link key={l.to || l.label} to={l.to} onClick={() => setMobileOpen(false)} className="block px-2 py-2 text-sm font-medium text-slate-600 hover:text-blue-700">
              {l.label}
            </Link>
          ))}
          <div className="pt-2">
            {isAuthenticated ? (
              <button onClick={() => { navigate('/admin'); setMobileOpen(false) }} className="w-full text-center text-sm font-semibold text-white bg-navy-900 px-4 py-2.5 rounded-lg">
                Buka Dashboard
              </button>
            ) : (
              <Link to="/login" onClick={() => setMobileOpen(false)} className="block text-center text-sm font-semibold text-white bg-navy-900 px-4 py-2.5 rounded-lg">
                Masuk
              </Link>
            )}
          </div>
        </div>
      )}
    </header>
  )
}

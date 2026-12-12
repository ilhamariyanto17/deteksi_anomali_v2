import { NavLink, useNavigate } from 'react-router-dom'
import {
  LayoutDashboard, Map, AlertTriangle, ClipboardCheck, Wrench,
  BarChart3, FileText, LineChart, Settings, HelpCircle, LogOut, Globe, UploadCloud,
  ShieldCheck, Building2, Users, GitCompareArrows, Target,
} from 'lucide-react'
import { useAuth } from '../auth/AuthContext.jsx'

const NAV_ITEMS = [
  { to: '/admin', label: 'Beranda', icon: LayoutDashboard, end: true },
  { to: '/admin/impor-data', label: 'Project', icon: UploadCloud },
  // Menu "Validator" ditambahkan secara kondisional di bawah (lihat
  // `visibleNavItems`) — hanya untuk user type=validator atau role=admin.
  { to: '/admin/validator', label: 'Validasi', icon: ShieldCheck, roles: ['validator'] },
  // Pengecekan Akurasi Data (shapefile Checker vs Validator) — dipindah dari kartu metode di menu Validasi.
  { to: '/admin/akurasi-data', label: 'Akurasi Data', icon: Target, roles: ['validator'] },
  // Menu "PARADIGM-A": hanya user type=operator atau role=admin (lihat `visibleNavItems`).
  // Sama seperti RoleRoute di modules/paradigma/routes.jsx dan middleware user.type:operator di backend.
  { to: '/admin/paradigma', label: 'PARADIGM-A', icon: AlertTriangle, roles: ['operator'] },
  // Menu "Perbandingan": bandingkan data project dengan SHP data sebelum cleansing (sementara). Tampil untuk semua user
  // login KECUALI type=validator (validator mengaksesnya lewat kartu "Analisis Perbandingan Cleansing" di menu Validasi).
  { to: '/admin/perbandingan', label: 'Perbandingan', icon: GitCompareArrows, hideFor: ['validator'] },
  { to: '/admin/peta', label: 'Peta', icon: Map },
  // { to: '/admin/anomali', label: 'Anomali', icon: AlertTriangle },
  // { to: '/admin/monitoring', label: 'Monitoring', icon: BarChart3 },
  // { to: '/admin/pemeriksaan', label: 'Pemeriksaan', icon: ClipboardCheck },
  // { to: '/admin/perbaikan', label: 'Perbaikan', icon: Wrench },
  // { to: '/admin/laporan', label: 'Laporan', icon: FileText },
  // { to: '/admin/analitik', label: 'Analitik', icon: LineChart },
  // { to: '/admin/pengaturan', label: 'Pengaturan', icon: Settings },
]

// Menu "Administrasi" — HANYA tampil untuk user role=admin (superuser data),
// konsisten dengan AdminRoute.jsx (frontend) & middleware `admin.only`
// (backend). Terpisah dari NAV_ITEMS di atas karena tidak dipengaruhi oleh
// `type` (admin/checker/validator), murni berdasarkan `role`.
const ADMIN_NAV_ITEMS = [
  { to: '/admin/manajemen/kantah', label: 'Manajemen Kantah', icon: Building2 },
  { to: '/admin/manajemen/pengguna', label: 'Manajemen Pengguna', icon: Users },
]

export default function Sidebar() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()

  // Item tanpa `roles` = tampil untuk semua user yang login. Item dengan
  // `roles` hanya tampil kalau user.type ada di daftar itu, ATAU dia admin
  // (role === 'admin', selalu boleh lihat semua menu).
  // `hideFor` menyembunyikan item untuk type tertentu (berlaku juga bila user itu admin).
  const visibleNavItems = NAV_ITEMS.filter(
    (item) =>
      (!item.roles || user?.role === 'admin' || item.roles.includes(user?.type)) &&
      !item.hideFor?.includes(user?.type)
  )

  return (
    <aside className="hidden lg:flex lg:flex-col w-64 shrink-0 bg-navy-900 text-slate-300 h-screen sticky top-0 z-[900]">
      <div className="flex items-center gap-3 px-5 py-5 border-b border-white/10">
        <img src="/logo-bpn.png" alt="Logo Kementerian ATR/BPN" className="w-10 h-10 rounded-full bg-white p-0.5 object-contain" />
        <div>
          <p className="text-white font-bold text-sm leading-tight">ATR/BPN</p>
          <p className="text-[11px] text-slate-400 leading-tight">maju dan modern</p>
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto py-4 px-3 space-y-1">
        {visibleNavItems.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) =>
              `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                isActive
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-300 hover:bg-white/5 hover:text-white'
              }`
            }
          >
            <Icon size={18} />
            {label}
          </NavLink>
        ))}

        {user?.role === 'admin' && (
          <div className="pt-4 mt-2 border-t border-white/10">
            <p className="px-3 pb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500">Administrasi</p>
            {ADMIN_NAV_ITEMS.map(({ to, label, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-amber-500/90 text-navy-900 shadow-sm'
                      : 'text-slate-300 hover:bg-white/5 hover:text-white'
                  }`
                }
              >
                <Icon size={18} />
                {label}
              </NavLink>
            ))}
          </div>
        )}
      </nav>

      <div className="px-3 pb-3 space-y-1">
        <button onClick={() => navigate('/')} className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-slate-300 hover:bg-white/5 hover:text-white transition-colors">
          <Globe size={18} /> Situs Publik
        </button>
        <a href="#" className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-slate-300 hover:bg-white/5 hover:text-white transition-colors">
          <HelpCircle size={18} /> Bantuan
        </a>
      </div>

      <div className="flex items-center gap-3 px-4 py-4 border-t border-white/10">
        <div className="w-9 h-9 rounded-full bg-slate-600 flex items-center justify-center text-xs font-semibold text-white">
          {(user?.name || 'PT').split(' ').map((s) => s[0]).slice(0, 2).join('')}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-white leading-tight truncate">{user?.name || 'Petugas'}</p>
          <p className="text-xs text-slate-400 leading-tight truncate">
            {user?.role === 'admin' ? 'Administrator (semua project)' : (user?.kantah ? `Kantah ${user.kantah.nama}` : 'Operator')}
          </p>
        </div>
        <button onClick={() => { logout(); navigate('/') }} title="Keluar" className="text-slate-400 hover:text-white shrink-0">
          <LogOut size={16} />
        </button>
      </div>
    </aside>
  )
}

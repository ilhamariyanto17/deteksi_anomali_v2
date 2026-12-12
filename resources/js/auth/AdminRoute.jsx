import { Navigate } from 'react-router-dom'
import { useAuth } from './AuthContext.jsx'

/**
 * Pembatas akses khusus untuk user dengan `role` = admin (superuser data),
 * dipakai untuk menu Manajemen Kantah & Manajemen Pengguna. Beda dari
 * RoleRoute (yang membatasi berdasarkan `type` untuk menu operasional
 * seperti Validator) — dua modul ini mengelola data GLOBAL lintas kantah,
 * jadi sengaja dicek lewat `role`, konsisten dengan middleware `admin.only`
 * di backend (lihat EnsureAdmin).
 */
export default function AdminRoute({ children }) {
  const { user } = useAuth()

  if (user?.role !== 'admin') {
    return <Navigate to="/admin" replace />
  }

  return children
}

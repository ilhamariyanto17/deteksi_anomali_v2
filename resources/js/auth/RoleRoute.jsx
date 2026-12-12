import { Navigate } from 'react-router-dom'
import { useAuth } from './AuthContext.jsx'

/**
 * Pembatas akses per-menu berdasarkan `user.type` (admin | checker | validator).
 * Dipasang DI DALAM <ProtectedRoute> (jadi user pasti sudah login di sini).
 *
 * `role === 'admin'` selalu diloloskan otomatis (superuser untuk urusan menu),
 * sama seperti EnsureUserType di backend — supaya keduanya konsisten.
 *
 * Kalau user tidak berhak, redirect ke /admin (Beranda) alih-alih menampilkan
 * halaman kosong/error.
 */
export default function RoleRoute({ allow = [], allowPeran = [], children }) {
  const { user } = useAuth()

  // `allowPeran`: peran modul Penilaian Kantah / Survei Lapangan (users.peran).
  // Dengan ini akses modul tidak lagi bergantung pada `type`, cukup `peran`.
  const boleh = user?.role === 'admin' || allow.includes(user?.type) || allowPeran.includes(user?.peran)

  if (!boleh) {
    return <Navigate to="/admin" replace />
  }

  return children
}

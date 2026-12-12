import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from './AuthContext.jsx'

export default function ProtectedRoute({ children }) {
  const { isAuthenticated, checking } = useAuth()
  const location = useLocation()

  // Sedang memverifikasi token tersimpan (GET /me) — tampilkan loading
  // singkat alih-alih langsung redirect ke /login (yang akan salah kalau
  // ternyata tokennya masih valid).
  if (checking) {
    return (
      <div className="min-h-screen flex items-center justify-center text-sm text-slate-400">
        Memuat sesi&hellip;
      </div>
    )
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />
  }

  return children
}

import { createContext, useContext, useEffect, useState } from 'react'
import { apiLogin, apiLogout, apiMe, TOKEN_STORAGE_KEY } from '../api/client.js'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null) // { id, name, username, role, kantah: {id, kode, nama, wilayah} | null }
  // "checking" = sedang memverifikasi token tersimpan ke backend (GET /me)
  // saat pertama kali app dibuka — supaya ProtectedRoute tidak buru-buru
  // redirect ke /login sebelum sempat tahu token itu masih valid atau tidak.
  const [checking, setChecking] = useState(true)

  useEffect(() => {
    const token = localStorage.getItem(TOKEN_STORAGE_KEY)
    if (!token) {
      setChecking(false)
      return
    }
    apiMe()
      .then(setUser)
      .catch(() => {
        localStorage.removeItem(TOKEN_STORAGE_KEY)
        setUser(null)
      })
      .finally(() => setChecking(false))
  }, [])

  const login = async (username, password) => {
    try {
      const { token, user: profil } = await apiLogin(username, password)
      localStorage.setItem(TOKEN_STORAGE_KEY, token)
      setUser(profil)
      return { success: true }
    } catch (err) {
      const message = err?.response?.data?.errors?.username?.[0]
        || err?.response?.data?.message
        || 'Username atau password salah.'
      return { success: false, message }
    }
  }

  const logout = async () => {
    await apiLogout()
    localStorage.removeItem(TOKEN_STORAGE_KEY)
    setUser(null)
  }

  return (
    <AuthContext.Provider value={{ user, login, logout, isAuthenticated: !!user, checking }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}

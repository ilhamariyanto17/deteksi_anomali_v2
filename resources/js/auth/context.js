import { createContext } from 'react'

// Objek context SENGAJA dipisah ke modul ini (tanpa komponen) supaya instance-nya stabil.
// Kalau createContext() ada di AuthContext.jsx, setiap kali file itu dievaluasi ulang oleh Vite HMR
// (mis. karena client.js yang diimpornya berubah) lahir context BARU: AuthProvider di main.jsx masih
// memakai yang lama, sedangkan useAuth() di komponen yang di-reload memakai yang baru -> error
// "useAuth must be used within AuthProvider" padahal AuthProvider jelas membungkus App.
export const AuthContext = createContext(null)

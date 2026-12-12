import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Crosshair, Eye, EyeOff, Loader2, Lock, LogIn, MapPin, User } from 'lucide-react'
import { useAuth } from '../../auth/AuthContext.jsx'

const NAVY = '#0F1F3D'
const BG_KANAN = '#F3F6FB'

const LEGENDA = [
  { label: 'Normal', warna: '#22c55e' },
  { label: 'Indikasi', warna: '#f59e0b' },
  { label: 'Anomali', warna: '#ef4444' },
]

/** Garis kontur tipis sebagai tekstur latar panel kanan. */
function Kontur() {
  const jalur = [
    'M520 -20 C 600 40, 560 120, 640 160 S 760 140, 820 200',
    'M480 10 C 570 70, 520 150, 620 200 S 760 190, 840 250',
    'M440 40 C 540 100, 480 180, 600 240 S 760 240, 860 300',
    'M400 70 C 510 130, 440 210, 580 280 S 760 290, 880 350',
    'M600 -20 C 660 30, 700 60, 760 40 S 860 20, 900 60',
  ]
  return (
    <svg className="pointer-events-none absolute right-0 top-0 h-[420px] w-[640px] max-w-full" viewBox="0 0 900 420" fill="none" aria-hidden="true">
      {jalur.map((d) => (
        <path key={d} d={d} stroke="#c3d0e6" strokeWidth="1.2" opacity="0.7" />
      ))}
    </svg>
  )
}

/** Siluet kota di pojok kanan bawah (sekadar ornamen). */
function Siluet() {
  return (
    <svg className="pointer-events-none absolute bottom-0 right-0 h-48 w-[520px] max-w-full" viewBox="0 0 520 190" aria-hidden="true">
      <path d="M0 190 V150 C60 120 120 140 170 130 S270 120 330 135 S440 150 520 120 V190 Z" fill="#e3eaf6" />
      <g fill="#d5dff0">
        <rect x="300" y="110" width="26" height="80" />
        <rect x="332" y="90" width="34" height="100" />
        <rect x="372" y="120" width="22" height="70" />
        <rect x="470" y="30" width="32" height="160" />
        <rect x="506" y="70" width="20" height="120" />
        <path d="M418 190 V96 h6 V70 h4 V40 h2 V70 h4 V96 h6 V190 Z" />
        <circle cx="426" cy="34" r="6" />
      </g>
      <g fill="#d5dff0">
        <circle cx="70" cy="128" r="16" />
        <rect x="68" y="130" width="4" height="40" />
        <circle cx="110" cy="136" r="12" />
        <rect x="108" y="138" width="4" height="32" />
        <circle cx="240" cy="128" r="18" />
        <rect x="238" y="132" width="4" height="40" />
      </g>
    </svg>
  )
}

/** Gelombang emas + navy di pojok kiri bawah panel kiri. */
function Gelombang() {
  return (
    <svg className="pointer-events-none absolute bottom-0 left-0 h-28 w-full" viewBox="0 0 800 110" preserveAspectRatio="none" aria-hidden="true">
      <path d="M0 110 V40 C140 90 300 100 480 80 S720 60 800 80 V110 Z" fill="#F5B82E" />
      <path d="M0 110 V70 C160 110 320 112 520 98 S740 90 800 100 V110 Z" fill={NAVY} />
    </svg>
  )
}

export default function Login() {
  const { login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const from = location.state?.from || '/admin'

  const submit = async (e) => {
    e.preventDefault()
    setLoading(true)
    setError('')
    const res = await login(username, password)
    setLoading(false)
    if (res.success) navigate(from, { replace: true })
    else setError(res.message)
  }

  const inputCls =
    'w-full rounded-xl border border-slate-300 bg-white py-3 pl-11 text-sm text-slate-800 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/25'

  return (
    <div className="flex min-h-screen" style={{ background: BG_KANAN }}>
      {/* ===== Panel kiri: identitas aplikasi ===== */}
      <section className="relative hidden w-[58%] shrink-0 flex-col justify-between overflow-hidden px-12 py-10 text-white lg:flex xl:px-16" style={{ background: NAVY }}>
        <img src="/login-peta.svg" alt="" aria-hidden="true" className="absolute inset-0 h-full w-full object-cover" />
        <div
          className="absolute inset-0"
          style={{ background: `linear-gradient(90deg, ${NAVY}EB 0%, ${NAVY}99 45%, ${NAVY}1A 100%)` }}
        />
        <Gelombang />

        <div className="relative flex items-center gap-5">
          <img src="/logo-bpn.png" alt="Logo Kementerian ATR/BPN" className="h-16 w-16 rounded-full bg-white p-1 object-contain" />
          <span className="h-14 w-px bg-white/30" />
          <div className="leading-tight">
            <p className="text-xl font-extrabold tracking-tight">KEMENTERIAN ATR/BPN</p>
            <p className="mt-1 text-sm italic text-slate-200">Melayani, Profesional, Terpercaya</p>
          </div>
        </div>

        <div className="relative max-w-xl">
          <h1 className="text-5xl font-extrabold leading-tight tracking-tight xl:text-6xl">GeoDashboard</h1>
          <p className="text-4xl font-bold leading-tight text-amber-400 xl:text-5xl">Anomali Bidang Tanah</p>
          <div className="my-6 h-1 w-16 rounded-full bg-amber-400" />
          <p className="max-w-sm text-lg leading-relaxed text-slate-100">
            Platform pemantauan dan analisis kualitas data spasial pertanahan.
          </p>
        </div>

        <div className="relative z-10 space-y-4 pb-16">
          <div className="inline-block rounded-xl border border-white/15 bg-[#0F1F3D]/70 px-5 py-4 backdrop-blur">
            <p className="flex items-center gap-2 text-sm font-bold tracking-wide">
              <MapPin size={16} /> PETA BIDANG TANAH
            </p>
            <ul className="mt-3 flex items-center divide-x divide-white/20 text-sm">
              {LEGENDA.map((l) => (
                <li key={l.label} className="flex items-center gap-2 px-4 first:pl-0 last:pr-0">
                  <i className="inline-block h-4 w-4 rounded-sm border-2" style={{ borderColor: l.warna }} />
                  {l.label}
                </li>
              ))}
            </ul>
          </div>
          <p className="flex items-center gap-2 text-xs text-slate-200">
            <Crosshair size={15} /> EPSG:23834 <span className="text-white/40">|</span> TM-3 Zone 48.2
          </p>
        </div>

        {/* Tepi melengkung menuju panel kanan */}
        <svg className="pointer-events-none absolute right-0 top-0 h-full w-28" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <path d="M100 0 V100 H0 C20 80, 75 45, 100 0 Z" fill={BG_KANAN} />
        </svg>
      </section>

      {/* ===== Panel kanan: form login ===== */}
      <main className="relative flex flex-1 flex-col items-center justify-center overflow-hidden px-5 py-10 sm:px-8">
        <Kontur />
        <Siluet />

        {/* Header ringkas untuk layar kecil (panel kiri disembunyikan) */}
        <Link to="/" className="relative mb-8 flex items-center gap-3 lg:hidden">
          <img src="/logo-bpn.png" alt="Logo Kementerian ATR/BPN" className="h-12 w-12 object-contain" />
          <div className="leading-tight">
            <p className="text-sm font-extrabold" style={{ color: NAVY }}>KEMENTERIAN ATR/BPN</p>
            <p className="text-xs italic text-slate-500">GeoDashboard Anomali Bidang Tanah</p>
          </div>
        </Link>

        <div className="relative w-full max-w-md rounded-3xl bg-white p-8 shadow-[0_20px_60px_-20px_rgba(15,31,61,0.25)] sm:p-10">
          <h2 className="text-3xl font-extrabold tracking-tight" style={{ color: NAVY }}>Selamat Datang</h2>
          <p className="mb-8 mt-2 text-sm text-slate-500">Silakan masuk menggunakan akun petugas Anda.</p>

          <form onSubmit={submit} className="space-y-5">
            <div>
              <label htmlFor="username" className="mb-1.5 block text-sm font-semibold" style={{ color: NAVY }}>Username</label>
              <div className="relative">
                <User size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-500" />
                <input
                  id="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Masukkan username"
                  autoComplete="username"
                  required
                  className={`${inputCls} pr-4`}
                />
              </div>
            </div>

            <div>
              <label htmlFor="password" className="mb-1.5 block text-sm font-semibold" style={{ color: NAVY }}>Password</label>
              <div className="relative">
                <Lock size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-500" />
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Masukkan password"
                  autoComplete="current-password"
                  required
                  className={`${inputCls} pr-12`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                  className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800"
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>

            {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-xs font-medium text-red-600">{error}</p>}

            <button
              type="submit"
              disabled={loading}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-700 py-3.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-800 disabled:opacity-60"
            >
              {loading ? <Loader2 size={18} className="animate-spin" /> : <LogIn size={18} />}
              {loading ? 'Memproses...' : 'Masuk ke Dashboard'}
            </button>
          </form>

          <div className="mt-6 flex items-center gap-3 text-xs text-slate-500">
            <span className="h-px flex-1 bg-slate-200" />
            Akses khusus petugas terdaftar
            <span className="h-px flex-1 bg-slate-200" />
          </div>
        </div>

        <div className="relative mt-8 space-y-2 text-center text-xs text-slate-500">
          <p>&copy; {new Date().getFullYear()} ATR/BPN &middot; GeoDashboard</p>
          <Link to="/" className="inline-block font-medium text-blue-700 hover:underline">&larr; Kembali ke Beranda</Link>
        </div>
      </main>
    </div>
  )
}

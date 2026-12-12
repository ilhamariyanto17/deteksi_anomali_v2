import { Routes, Route } from 'react-router-dom'
import PublicLayout from './layouts/PublicLayout.jsx'
import DashboardLayout from './layouts/DashboardLayout.jsx'
import ProtectedRoute from './auth/ProtectedRoute.jsx'
import RoleRoute from './auth/RoleRoute.jsx'
import AdminRoute from './auth/AdminRoute.jsx'
import { PENILAIAN_ROUTES } from './modules/penilaian/index.js'
import { ValidatorGerbang } from './modules/penilaian/routes.jsx'
import { PARADIGMA_ROUTES } from './modules/paradigma/index.js'

// Public pages
import LandingBeranda from './pages/public/LandingBeranda.jsx'
import DeteksiAnomali from './pages/public/DeteksiAnomali.jsx'
import PetaAnomaliPublic from './pages/public/PetaAnomaliPublic.jsx'
import KantorDetailPublic from './pages/public/KantorDetailPublic.jsx'
import LaporanPublic from './pages/public/LaporanPublic.jsx'
import Tentang from './pages/public/informasi/Tentang.jsx'
import Panduan from './pages/public/informasi/Panduan.jsx'
import Faq from './pages/public/informasi/Faq.jsx'
import Kontak from './pages/public/informasi/Kontak.jsx'
import KebijakanData from './pages/public/informasi/KebijakanData.jsx'
import Login from './pages/public/Login.jsx'

// Admin (dashboard) pages
import Dashboard from './pages/admin/Dashboard.jsx'
import Peta from './pages/admin/Peta.jsx'
import Anomali from './pages/admin/Anomali.jsx'
import ImporData from './pages/admin/ImporData.jsx'
import Validator from './pages/admin/Validator.jsx'
import AkurasiData from './pages/admin/AkurasiData.jsx'
import ValidasiArcgisPostgis from './pages/admin/ValidasiArcgisPostgis.jsx'
import Perbandingan from './pages/admin/Perbandingan.jsx'
import Pemeriksaan from './pages/admin/Pemeriksaan.jsx'
import Perbaikan from './pages/admin/Perbaikan.jsx'
import Monitoring from './pages/admin/Monitoring.jsx'
import Laporan from './pages/admin/Laporan.jsx'
import Analitik from './pages/admin/Analitik.jsx'
import Pengaturan from './pages/admin/Pengaturan.jsx'
import ManajemenKantah from './pages/admin/ManajemenKantah.jsx'
import ManajemenPengguna from './pages/admin/ManajemenPengguna.jsx'

function Public({ children }) {
  return <PublicLayout>{children}</PublicLayout>
}

export default function App() {
  return (
    <Routes>
      {/* ---------- Situs publik ---------- */}
      <Route path="/" element={<Public><LandingBeranda /></Public>} />
      <Route path="/deteksi-anomali" element={<Public><DeteksiAnomali /></Public>} />
      <Route path="/peta-anomali" element={<Public><PetaAnomaliPublic /></Public>} />
      <Route path="/peta-anomali/kantor/:id" element={<Public><KantorDetailPublic /></Public>} />
      <Route path="/laporan" element={<Public><LaporanPublic /></Public>} />
      <Route path="/informasi/tentang" element={<Public><Tentang /></Public>} />
      <Route path="/informasi/panduan" element={<Public><Panduan /></Public>} />
      <Route path="/informasi/faq" element={<Public><Faq /></Public>} />
      <Route path="/informasi/kontak" element={<Public><Kontak /></Public>} />
      <Route path="/informasi/kebijakan-data" element={<Public><KebijakanData /></Public>} />
      <Route path="/login" element={<Login />} />

      {/* ---------- Dashboard petugas (terproteksi) ---------- */}
      <Route
        path="/admin/*"
        element={
          <ProtectedRoute>
            <DashboardLayout>
              <Routes>
                <Route index element={<Dashboard />} />
                <Route path="peta" element={<Peta />} />
                <Route path="anomali" element={<Anomali />} />
                <Route path="impor-data" element={<ImporData />} />
                <Route path="perbandingan" element={<Perbandingan />} />
                <Route path="validator" element={<RoleRoute allow={['validator']}><ValidatorGerbang><Validator /></ValidatorGerbang></RoleRoute>} />
                <Route path="validator/arcgis-postgis" element={<RoleRoute allow={['validator']}><ValidasiArcgisPostgis /></RoleRoute>} />
                {/* Pengecekan Akurasi Data (dulu metode di menu Validasi): shapefile Checker vs Validator. */}
                <Route path="akurasi-data" element={<RoleRoute allow={['validator']}><AkurasiData /></RoleRoute>} />
                {/* Metode ketiga Validator: Penilaian Ahli Kantah (+ Survei Lapangan baru, tahap 6).
                    Path di sini relatif terhadap /admin: validator/penilaian-kantah[/antrian|/klaim/:id|/hasil] */}
                {PENILAIAN_ROUTES}
                {/* Menu PARADIGM-A (deteksi anomali via layanan FastAPI) — khusus user type=operator (+ admin).
                    Path: paradigma, paradigma/proyek/:id, paradigma/dataset/:id, paradigma/job[/:id], paradigma/konfigurasi */}
                {PARADIGMA_ROUTES}
                <Route path="pemeriksaan" element={<Pemeriksaan />} />
                <Route path="pemeriksaan/:nib" element={<Pemeriksaan />} />
                <Route path="perbaikan" element={<Perbaikan />} />
                <Route path="perbaikan/:nib" element={<Perbaikan />} />
                <Route path="monitoring" element={<Monitoring />} />
                <Route path="laporan" element={<Laporan />} />
                <Route path="analitik" element={<Analitik />} />
                <Route path="pengaturan" element={<Pengaturan />} />
                {/* ---------- Administrasi (khusus admin) ---------- */}
                <Route path="manajemen/kantah" element={<AdminRoute><ManajemenKantah /></AdminRoute>} />
                <Route path="manajemen/pengguna" element={<AdminRoute><ManajemenPengguna /></AdminRoute>} />
              </Routes>
            </DashboardLayout>
          </ProtectedRoute>
        }
      />
    </Routes>
  )
}

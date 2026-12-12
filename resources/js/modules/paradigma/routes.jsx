import { Route } from 'react-router-dom'
import RoleRoute from '../../auth/RoleRoute.jsx'
import ParadigmaLayout from './ParadigmaLayout.jsx'
import ProyekPage from './pages/ProyekPage.jsx'
import ProyekDetailPage from './pages/ProyekDetailPage.jsx'
import DatasetPage from './pages/DatasetPage.jsx'
import JobPage from './pages/JobPage.jsx'
import JobDetailPage from './pages/JobDetailPage.jsx'
import KonfigurasiPage from './pages/KonfigurasiPage.jsx'

/**
 * Route menu PARADIGM-A. Diletakkan di dalam <Routes> bersarang "/admin/*" (App.jsx), jadi path
 * RELATIF terhadap /admin; navigasi di dalam modul memakai path absolut (PARADIGMA_PATH).
 *
 *   /admin/paradigma                      -> daftar proyek
 *   /admin/paradigma/proyek/:projectId    -> detail proyek (dataset + job)
 *   /admin/paradigma/dataset/:datasetId   -> role layer, mapping, validasi, buat job
 *   /admin/paradigma/job                  -> riwayat job
 *   /admin/paradigma/job/:jobId           -> detail job (Gate 0, hasil, ekspor)
 *   /admin/paradigma/konfigurasi          -> versi config mesin
 *
 * Hanya user type=operator (dan role=admin, otomatis lolos di RoleRoute). Backend memeriksa hal
 * yang sama lewat middleware user.type:operator pada /api/paradigma/*.
 */
export const PARADIGMA_ROUTES = (
  <Route
    path="paradigma"
    element={
      <RoleRoute allow={['operator']}>
        <ParadigmaLayout />
      </RoleRoute>
    }
  >
    <Route index element={<ProyekPage />} />
    <Route path="proyek/:projectId" element={<ProyekDetailPage />} />
    <Route path="dataset/:datasetId" element={<DatasetPage />} />
    <Route path="job" element={<JobPage />} />
    <Route path="job/:jobId" element={<JobDetailPage />} />
    <Route path="konfigurasi" element={<KonfigurasiPage />} />
  </Route>
)

import { useNavigate } from 'react-router-dom'
import { MapPinned } from 'lucide-react'
import IndonesiaMap from '../../components/public/IndonesiaMap.jsx'

export default function PetaAnomaliPublic() {
  const navigate = useNavigate()

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10">
      <div className="mb-5">
        <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 flex items-center gap-2">
          <MapPinned size={22} className="text-blue-600" /> Peta Anomali Bidang Tanah Se-Indonesia
        </h1>
        <p className="text-sm text-slate-500 mt-1">
          Klik salah satu kluster provinsi untuk melihat kantor BPN di dalamnya, lalu klik kantor untuk melihat sebaran bidang tanah dan anomalinya.
        </p>
      </div>

      <IndonesiaMap height="640px" onSelectKantor={(k) => navigate(`/peta-anomali/kantor/${k.id}`)} />
    </div>
  )
}

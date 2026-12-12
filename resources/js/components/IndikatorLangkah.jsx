const LANGKAH_WIZARD = ['Pilih Metode', 'Upload & Konfigurasi', 'Proses', 'Hasil']

/** Indikator langkah di bagian atas wizard. `langkahAktif` 1-based, cocok dengan urutan `daftar`. */
export default function IndikatorLangkah({ langkahAktif, daftar = LANGKAH_WIZARD }) {
  return (
    <div className="flex items-center gap-2 text-xs sm:text-sm overflow-x-auto">
      {daftar.map((label, i) => {
        const nomor = i + 1
        const aktif = nomor === langkahAktif
        const selesai = nomor < langkahAktif
        return (
          <div key={label} className="flex items-center gap-2 shrink-0">
            {i > 0 && <span className="w-6 sm:w-10 h-px bg-slate-200" />}
            <div className="flex items-center gap-1.5">
              <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-semibold shrink-0 ${
                aktif ? 'bg-blue-600 text-white' : selesai ? 'bg-blue-100 text-blue-600' : 'bg-slate-200 text-slate-500'
              }`}>
                {nomor}
              </span>
              <span className={aktif ? 'text-slate-800 font-medium' : 'text-slate-400'}>{label}</span>
            </div>
          </div>
        )
      })}
    </div>
  )
}

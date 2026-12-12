/**
 * Kartu slot bernomor (gaya prototipe v7): nomor, judul, sub, tanda "diperlukan", isi, dan keterangan pemakaian.
 * Dipakai di halaman Validasi dengan hasil ArcGIS dan Analisis Perbandingan Cleansing.
 */
export default function SlotUnggah({ no, judul, sub, isi, pakai, children }) {
  return (
    <div className={`card p-4 space-y-3 ${isi ? 'border-blue-300' : ''}`}>
      <div className="flex items-start gap-3">
        <span className="w-6 h-6 rounded-full bg-blue-600 text-white text-xs font-bold grid place-items-center shrink-0">{no}</span>
        <div className="min-w-0">
          <p className="text-sm font-bold text-slate-900">{judul}</p>
          <p className="text-[13px] text-slate-500">{sub}</p>
        </div>
        <span className="ml-auto shrink-0 text-[11px] font-semibold rounded-full bg-blue-50 text-blue-700 px-2 py-0.5">diperlukan</span>
      </div>
      {children}
      {pakai && <p className="text-xs text-slate-400">Dipakai untuk: {pakai}</p>}
    </div>
  )
}

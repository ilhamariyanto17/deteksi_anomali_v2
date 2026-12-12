/** Ikon (i) bulat dengan penjelasan saat di-hover — pengganti paragraf bantuan di bawah judul kartu. */
export default function InfoTip({ teks, kanan }) {
  return (
    <span className="relative group inline-grid place-items-center w-4 h-4 ml-1.5 align-middle rounded-full border border-slate-400 bg-white text-[10px] font-bold text-slate-500 cursor-help">
      i
      <span
        className={`hidden group-hover:block absolute top-[22px] ${kanan ? '-right-2.5' : '-left-2.5'} w-[280px] z-50 rounded-lg bg-slate-900 px-3 py-2.5 text-left text-xs font-normal normal-case tracking-normal leading-normal text-white`}
      >
        {teks}
      </span>
    </span>
  )
}

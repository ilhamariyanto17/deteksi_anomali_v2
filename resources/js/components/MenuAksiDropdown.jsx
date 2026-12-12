import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ChevronDown } from 'lucide-react'

/**
 * Tombol dropdown kecil untuk kolom aksi tabel (mis. "Unduh" dan "Hapus" di Impor Data).
 *
 * Menu terbuka KE BAWAH tepat di bawah tombol (rata kiri dengan tombol, otomatis naik ke atas
 * kalau ruang bawah tidak cukup) dan daftar itemnya tersusun vertikal. Dirender lewat portal ke
 * <body> dengan `position: fixed`, supaya tidak terpotong container `overflow-x-auto` tabel dan
 * tidak bergeser oleh `transform` milik elemen induk.
 * Menutup otomatis saat klik di luar, tekan Esc, scroll, atau ukuran jendela berubah.
 *
 * items: [{ key, label, hint?, onClick, disabled?, danger? }]
 * tone : 'blue' | 'red' — warna tombol pemicu.
 */
export default function MenuAksiDropdown({ label, icon: Icon, items, tone = 'blue', title }) {
  const [pos, setPos] = useState(null)
  const tombolRef = useRef(null)
  const menuRef = useRef(null)

  const tutup = () => setPos(null)

  useEffect(() => {
    if (!pos) return undefined
    const diLuar = (e) => {
      if (tombolRef.current?.contains(e.target) || menuRef.current?.contains(e.target)) return
      tutup()
    }
    const esc = (e) => { if (e.key === 'Escape') tutup() }
    document.addEventListener('mousedown', diLuar)
    document.addEventListener('keydown', esc)
    window.addEventListener('scroll', tutup, true)
    window.addEventListener('resize', tutup)
    return () => {
      document.removeEventListener('mousedown', diLuar)
      document.removeEventListener('keydown', esc)
      window.removeEventListener('scroll', tutup, true)
      window.removeEventListener('resize', tutup)
    }
  }, [pos])

  const toggle = () => {
    if (pos) { tutup(); return }
    const r = tombolRef.current.getBoundingClientRect()
    const perkiraanTinggi = items.length * 44 + 8
    const keAtas = r.bottom + perkiraanTinggi > window.innerHeight && r.top > perkiraanTinggi
    const LEBAR_MENU = 220
    setPos({
      left: Math.max(8, Math.min(r.left, window.innerWidth - LEBAR_MENU - 8)),
      top: keAtas ? undefined : r.bottom + 4,
      bottom: keAtas ? window.innerHeight - r.top + 4 : undefined,
    })
  }

  const warnaTombol = tone === 'red'
    ? 'text-slate-500 hover:text-red-600'
    : 'text-blue-600 hover:text-blue-700'

  return (
    <>
      <button
        ref={tombolRef}
        type="button"
        onClick={toggle}
        title={title}
        aria-haspopup="menu"
        aria-expanded={!!pos}
        className={`flex items-center gap-1 font-medium ${warnaTombol}`}
      >
        {Icon && <Icon size={13} />} {label} <ChevronDown size={12} className={pos ? 'rotate-180 transition-transform' : 'transition-transform'} />
      </button>

      {pos && createPortal(
        <div
          ref={menuRef}
          role="menu"
          style={{ position: 'fixed', left: pos.left, top: pos.top, bottom: pos.bottom, width: 220, zIndex: 60 }}
          className="flex flex-col rounded-lg border border-slate-200 bg-white shadow-lg py-1 text-xs"
        >
          {items.map((it) => (
            <button
              key={it.key}
              type="button"
              role="menuitem"
              disabled={it.disabled}
              onClick={() => { tutup(); it.onClick?.() }}
              className={`w-full text-left px-3 py-1.5 disabled:opacity-40 disabled:cursor-not-allowed ${
                it.danger ? 'text-red-600 hover:bg-red-50' : 'text-slate-700 hover:bg-slate-50'
              }`}
            >
              <span className="block font-medium">{it.label}</span>
              {it.hint && <span className="block text-[10px] font-normal text-slate-400">{it.hint}</span>}
            </button>
          ))}
        </div>,
        document.body
      )}
    </>
  )
}
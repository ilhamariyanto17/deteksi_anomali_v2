import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { Check, ChevronDown, Search, X } from 'lucide-react'

/** Tebalkan bagian label yang cocok dengan kata pencarian. */
function Sorot({ teks, kata }) {
  if (!kata.length) return teks
  const re = new RegExp(`(${kata.map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'ig')
  return String(teks).split(re).map((b, i) => (i % 2 ? <mark key={i} className="bg-transparent text-blue-700 font-semibold">{b}</mark> : b))
}

/**
 * Dropdown yang bisa diketik (cari). Ganti <select> bila opsinya banyak.
 *  options: [{ value, label, grup?, tetap? }]   value: nilai terpilih   onChange(value)
 *    grup  = judul kelompok (opsi berurutan dengan grup sama ditampilkan di bawah satu judul)
 *    tetap = true → opsi selalu tampil walau tidak cocok dengan kata pencarian (mis. "Unggah berkas…")
 *  kosong:  label opsi "kosong" (value '') — mis. "(tidak ada)"; tidak ditampilkan bila tidak diisi.
 * Panel memakai posisi fixed supaya tidak terpotong tabel/kartu yang overflow.
 */
export default function PilihanCari({ value, options, onChange, kosong, placeholder = 'Pilih…', disabled, className = '', lebarPanel }) {
  const [buka, setBuka] = useState(false)
  const [q, setQ] = useState('')
  const [aktif, setAktif] = useState(0)
  const [pos, setPos] = useState(null)
  const tombol = useRef(null)
  const panel = useRef(null)
  const input = useRef(null)

  const semua = useMemo(() => (kosong != null ? [{ value: '', label: kosong }, ...options] : options), [options, kosong])
  const kata = useMemo(() => q.trim().toLowerCase().split(/\s+/).filter(Boolean), [q])
  const tersaring = useMemo(() => {
    return kata.length ? semua.filter((o) => o.tetap || kata.every((k) => String(o.label).toLowerCase().includes(k))) : semua
  }, [semua, kata])
  const terpilih = semua.find((o) => o.value === (value ?? ''))

  const hitungPosisi = () => {
    const r = tombol.current?.getBoundingClientRect()
    if (!r) return
    const lebar = Math.max(r.width, lebarPanel || 0)
    const kiri = Math.min(r.left, window.innerWidth - lebar - 8)
    const ruangBawah = window.innerHeight - r.bottom
    const diAtas = ruangBawah < 280 && r.top > ruangBawah
    setPos({ left: Math.max(8, kiri), width: lebar, ...(diAtas ? { bottom: window.innerHeight - r.top + 4 } : { top: r.bottom + 4 }) })
  }

  const tutup = () => { setBuka(false); setQ('') }
  const pilih = (o) => { onChange(o.value); tutup(); tombol.current?.focus() }

  useEffect(() => {
    if (!buka) return undefined
    hitungPosisi()
    setAktif(Math.max(0, semua.findIndex((o) => o.value === (value ?? ''))))
    setTimeout(() => input.current?.focus(), 0)
    const diluar = (e) => { if (!panel.current?.contains(e.target) && !tombol.current?.contains(e.target)) tutup() }
    const ulang = (e) => { if (!panel.current?.contains(e.target)) hitungPosisi() }
    document.addEventListener('mousedown', diluar)
    window.addEventListener('resize', hitungPosisi)
    window.addEventListener('scroll', ulang, true)
    return () => {
      document.removeEventListener('mousedown', diluar)
      window.removeEventListener('resize', hitungPosisi)
      window.removeEventListener('scroll', ulang, true)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [buka])

  useEffect(() => { setAktif(0) }, [q])
  useEffect(() => { panel.current?.querySelector('[data-aktif="true"]')?.scrollIntoView({ block: 'nearest' }) }, [aktif, buka])

  const tekan = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setAktif((a) => Math.min(a + 1, tersaring.length - 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setAktif((a) => Math.max(a - 1, 0)) }
    else if (e.key === 'Enter') { e.preventDefault(); if (tersaring[aktif]) pilih(tersaring[aktif]) }
    else if (e.key === 'Escape') { e.preventDefault(); tutup(); tombol.current?.focus() }
    else if (e.key === 'Tab') tutup()
  }

  return (
    <>
      <button
        ref={tombol} type="button" disabled={disabled}
        onClick={() => setBuka((b) => !b)}
        onKeyDown={(e) => { if (!buka && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); setBuka(true) } }}
        aria-haspopup="listbox" aria-expanded={buka}
        className={`flex items-center justify-between gap-2 text-left bg-white border rounded-lg px-3 transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500/30 disabled:bg-slate-50 disabled:opacity-60 disabled:cursor-not-allowed ${buka ? 'border-blue-500 ring-2 ring-blue-500/20' : 'border-slate-300 hover:border-slate-400'} ${className}`}
      >
        <span className={`truncate ${terpilih && terpilih.value !== '' ? 'text-slate-800' : 'text-slate-400'}`}>{terpilih ? terpilih.label : placeholder}</span>
        <ChevronDown size={14} className={`shrink-0 text-slate-400 transition-transform ${buka ? 'rotate-180' : ''}`} />
      </button>
      {buka && pos && (
        <div ref={panel} style={{ position: 'fixed', zIndex: 2000, ...pos }} className="bg-white border border-slate-200 rounded-xl shadow-xl ring-1 ring-black/5 overflow-hidden">
          <div className="flex items-center gap-2 px-3 bg-slate-50 border-b border-slate-200">
            <Search size={14} className="text-slate-400 shrink-0" />
            <input
              ref={input} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={tekan}
              placeholder="Ketik untuk mencari…" autoComplete="off"
              className="w-full h-10 text-sm bg-transparent placeholder:text-slate-400 focus:outline-none"
            />
            {q && (
              <button type="button" onClick={() => { setQ(''); input.current?.focus() }} aria-label="Hapus pencarian" className="shrink-0 text-slate-400 hover:text-slate-600">
                <X size={14} />
              </button>
            )}
          </div>
          <ul role="listbox" className="max-h-60 overflow-y-auto p-1">
            {tersaring.filter((o) => !o.tetap).length === 0 && <li className="px-3 py-6 text-center text-xs text-slate-400">Tidak ada yang cocok dengan “{q}”</li>}
            {tersaring.map((o, i) => {
              const dipilih = o.value === (value ?? '')
              const judulGrup = o.grup && o.grup !== tersaring[i - 1]?.grup
              return (
                <Fragment key={o.value === '' ? '__kosong' : o.value}>
                  {judulGrup && <li role="presentation" className="px-2.5 pt-2 pb-1 text-[10px] font-semibold uppercase tracking-wide text-slate-400">{o.grup}</li>}
                  <li
                    role="option" aria-selected={dipilih}
                    data-aktif={i === aktif} title={String(o.label)}
                    onMouseEnter={() => setAktif(i)} onClick={() => pilih(o)}
                    className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-sm cursor-pointer ${i === aktif ? 'bg-blue-50' : ''} ${dipilih ? 'text-blue-700 font-medium' : 'text-slate-700'} ${o.value === '' ? 'italic text-slate-500' : ''}`}
                  >
                    <span className="truncate"><Sorot teks={o.label} kata={kata} /></span>
                    {dipilih && <Check size={14} className="shrink-0 text-blue-600" />}
                  </li>
                </Fragment>
              )
            })}
          </ul>
          <div className="flex items-center justify-between px-3 py-1.5 border-t border-slate-100 bg-slate-50 text-[11px] text-slate-400">
            <span>{kata.length ? `${tersaring.filter((o) => !o.tetap).length} dari ${semua.filter((o) => !o.tetap).length}` : `${semua.filter((o) => !o.tetap).length} pilihan`}</span>
            <span className="hidden sm:inline">↑↓ pilih · Enter · Esc</span>
          </div>
        </div>
      )}
    </>
  )
}
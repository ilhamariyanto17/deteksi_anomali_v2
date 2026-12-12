import { useMemo, useState } from 'react'
import { Info, ChevronRight, ChevronDown } from 'lucide-react'
import { formatNumber, formatPercent } from '../utils/format.js'
import RincianTitikPerbaikan from './RincianTitikPerbaikan.jsx'
import RincianSifatBidangTdkTepat from './RincianSifatBidangTdkTepat.jsx'

/**
 * Tiga jenis data duplikat (hasil membandingkan antar-baris). TIDAK termasuk 7 kategori anomali
 * dan tidak dihitung di Total Anomali — ditampilkan terpisah di bawah daftar kategori.
 */
const JENIS_DUPLIKAT = [
  { kode: 'id_duplikat', nama: 'ID Duplikat', warna: '#F59E0B' },
  { kode: 'nib_duplikat', nama: 'NIB Duplikat', warna: '#EC4899' },
  { kode: 'geometri_duplikat', nama: 'Geometri Duplikat', warna: '#0EA5E9' },
]

/**
 * Panel "Distribusi 7 Kategori Anomali" gaya list (dropdown "Semua Kategori"
 * + baris kategori dengan progress bar persentase) — pengganti tampilan bar
 * chart lama (lihat AnomaliBarChart.jsx) di halaman Beranda admin, sesuai
 * desain referensi.
 *
 * AnomaliBarChart.jsx TIDAK dihapus/diubah — komponen itu tetap dipakai di
 * LandingBeranda publik & tempat lain, komponen ini murni tambahan.
 *
 * Props sengaja disamakan dengan AnomaliBarChart (data/total/selectedKode/
 * onSelectKode) supaya tinggal tukar komponennya saja di Dashboard.jsx tanpa
 * mengubah logic filter peta (CQL_FILTER WMS) yang sudah ada.
 *
 * CATATAN: sebelumnya komponen ini men-slice ke 5 kategori teratas dulu, baru
 * memunculkan sisanya lewat tombol "Lihat Selengkapnya" yang meng-expand list
 * ini sendiri (lihat riwayat JUMLAH_DEFAULT_TAMPIL/tampilkanSemua). Sekarang
 * SEMUA 7 kategori langsung dirender tanpa collapse — "Lihat Selengkapnya" di
 * bawah list tetap ada, tapi fungsinya sudah berubah jadi tautan navigasi ke
 * halaman Project (/admin/import-data), BUKAN expand/collapse lagi.
 */
export default function DistribusiAnomaliList({ data, total, selectedKode, onSelectKode, rincianTitik, rincianBidTdkTepat, rincianDuplikat = null, totalBidang = 0, rekonsiliasi = null, kodeRincian = null, onPilihRincian = null }) {
  const sorted = useMemo(() => [...data].sort((a, b) => b.jumlah - a.jumlah), [data])
  // Kategori yang rinciannya sedang dibuka (chevron), mis. { overlap_gap: true }.
  // Yang punya rincian: Overlap-gap (titik overlap/gap menurut perbaikan manual/otomatis)
  // dan Bidang tidak tepat (menurut keterangan sistematik/non-sistematik).
  const [bukaKode, setBukaKode] = useState({})
  const rincianKategori = { overlap_gap: rincianTitik, bidang_tdk_tepat: rincianBidTdkTepat }
  // Baris "Data Duplikat" (chevron) terbuka -> tampil ID / NIB / Geometri Duplikat.
  const [bukaDuplikat, setBukaDuplikat] = useState(false)
  const duplikatAktif = JENIS_DUPLIKAT.some((j) => j.kode === selectedKode)

  function pilihKode(kode) {
    onSelectKode?.(selectedKode === kode ? null : kode)
  }

  return (
    <div className="space-y-3 h-full flex flex-col">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-1.5">
            <span className="text-2xl font-bold text-slate-800">{formatNumber(total)}</span>
            <span className="text-[11px] text-slate-500">Total Anomali</span>
            <Info size={12} className="text-slate-300" />
          </div>
          <p className="text-[11px] text-slate-400 mt-0.5 max-w-[220px]">
            Menampilkan semua kategori anomali di peta. Pilih salah satu kategori untuk melihat rinciannya.
          </p>
        </div>
        <select
          value={sorted.some((d) => d.kode === selectedKode) ? selectedKode : ''}
          onChange={(e) => onSelectKode?.(e.target.value || null)}
          className="text-xs border border-slate-300 rounded-lg px-2 py-1.5 bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/40 max-w-[150px] shrink-0"
        >
          <option value="">Semua Kategori</option>
          {sorted.map((d) => (
            <option key={d.kode} value={d.kode}>{d.nama}</option>
          ))}
        </select>
      </div>

      <div className="flex-1 flex flex-col justify-center">
        <div className="grid grid-cols-[minmax(0,1fr)_64px_104px] gap-2 text-[11px] font-medium text-slate-400 pb-1.5 border-b border-slate-100">
          <span>Kategori</span>
          <span className="text-right">Jumlah</span>
          <span className="text-right">Persentase</span>
        </div>

        <ul>
          {sorted.map((d) => {
            const aktif = selectedKode === d.kode
            const bisaDibuka = rincianKategori[d.kode] !== undefined
            const terbuka = bisaDibuka && Boolean(bukaKode[d.kode])
            const judulRincian = d.kode === 'overlap_gap'
              ? 'rincian overlap-gap (manual / otomatis)'
              : 'rincian sistematik / non-sistematik'
            return (
              <li key={d.kode}>
                {/* div role="button" (bukan <button>) karena di dalamnya ada tombol chevron —
                    <button> bersarang tidak valid di HTML. */}
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => pilihKode(d.kode)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      pilihKode(d.kode)
                    }
                  }}
                  className={`w-full grid grid-cols-[minmax(0,1fr)_64px_104px] gap-2 items-center py-2 border-b border-slate-50 last:border-0 text-left rounded-md transition cursor-pointer ${
                    aktif ? 'bg-slate-50' : 'hover:bg-slate-50'
                  }`}
                >
                  <span className="flex items-center gap-1.5 min-w-0 text-xs">
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: d.warna, opacity: selectedKode && !aktif ? 0.35 : 1 }}
                    />
                    <span className={`truncate ${aktif ? 'text-slate-800 font-semibold' : 'text-slate-600'}`}>{d.nama}</span>
                    {bisaDibuka && (
                      <button
                        type="button"
                        aria-expanded={terbuka}
                        title={terbuka ? `Sembunyikan ${judulRincian}` : `Lihat ${judulRincian}`}
                        onClick={(e) => {
                          e.stopPropagation()
                          setBukaKode((prev) => ({ ...prev, [d.kode]: !prev[d.kode] }))
                        }}
                        className="shrink-0 p-0.5 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-200/60"
                      >
                        <ChevronDown size={13} className={`transition-transform ${terbuka ? 'rotate-180' : ''}`} />
                      </button>
                    )}
                  </span>
                  <span className="text-xs text-slate-500 text-right whitespace-nowrap tabular-nums">{formatNumber(d.jumlah)}</span>
                  <span className="flex items-center gap-1.5 justify-end">
                    <span className="w-9 h-1.5 rounded-full bg-slate-100 overflow-hidden shrink-0">
                      <span
                        className="block h-full rounded-full"
                        style={{
                          width: `${Math.min(100, d.persentase)}%`,
                          backgroundColor: d.warna,
                          opacity: selectedKode && !aktif ? 0.35 : 1,
                        }}
                      />
                    </span>
                    <span className="text-[11px] text-slate-500 w-[50px] text-right shrink-0 whitespace-nowrap tabular-nums">{formatPercent(d.persentase, 2)}</span>
                  </span>
                </div>
                {terbuka && (
                  <div className="ml-3.5 mt-1 mb-2 rounded-md border border-slate-100 bg-slate-50/60 p-2">
                    {d.kode === 'overlap_gap'
                      ? <RincianTitikPerbaikan rincian={rincianTitik} aktif={kodeRincian} onPilih={onPilihRincian} totalUnik={d.jumlah} totalAnomali={total} />
                      : <RincianSifatBidangTdkTepat rincian={rincianBidTdkTepat} aktif={kodeRincian} onPilih={onPilihRincian} totalAnomali={total} />}
                  </div>
                )}
              </li>
            )
          })}
          {/* Data Duplikat: baris di daftar yang sama, gaya & dropdown mengikuti Overlap-gap.
              Isinya ID / NIB / Geometri Duplikat. Tidak dihitung di Total Anomali, jadi kolom
              Jumlah/Persentase baris induk dikosongkan (satu bidang bisa kembar ID sekaligus NIB). */}
          {rincianDuplikat && (
            <li>
              <div
                role="button"
                tabIndex={0}
                onClick={() => setBukaDuplikat((v) => !v)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    setBukaDuplikat((v) => !v)
                  }
                }}
                className={`w-full grid grid-cols-[minmax(0,1fr)_64px_104px] gap-2 items-center py-2 border-b border-slate-50 last:border-0 text-left rounded-md transition cursor-pointer ${
                  duplikatAktif ? 'bg-slate-50' : 'hover:bg-slate-50'
                }`}
              >
                <span className="flex items-center gap-1.5 min-w-0 text-xs">
                  <span className="w-2 h-2 rounded-full shrink-0 bg-slate-400" style={{ opacity: selectedKode && !duplikatAktif ? 0.35 : 1 }} />
                  <span className={`truncate ${duplikatAktif ? 'text-slate-800 font-semibold' : 'text-slate-600'}`}>Data Duplikat</span>
                  <button
                    type="button"
                    aria-expanded={bukaDuplikat}
                    title={bukaDuplikat ? 'Sembunyikan ID / NIB / geometri duplikat' : 'Lihat ID / NIB / geometri duplikat'}
                    onClick={(e) => {
                      e.stopPropagation()
                      setBukaDuplikat((v) => !v)
                    }}
                    className="shrink-0 p-0.5 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-200/60"
                  >
                    <ChevronDown size={13} className={`transition-transform ${bukaDuplikat ? 'rotate-180' : ''}`} />
                  </button>
                </span>
                <span className="text-xs text-slate-300 text-right">&ndash;</span>
                <span className="text-[11px] text-slate-300 text-right pr-1">&ndash;</span>
              </div>
              {bukaDuplikat && (
                <div className="ml-3.5 mt-1 mb-2 rounded-md border border-slate-100 bg-slate-50/60 p-2">
                  <table className="w-full text-[11px]">
                    <thead>
                      <tr className="text-slate-400">
                        <th className="text-left font-medium pb-1">Jenis</th>
                        <th className="text-right font-medium pb-1">Jumlah</th>
                      </tr>
                    </thead>
                    <tbody>
                      {JENIS_DUPLIKAT.map((j) => {
                        const aktif = selectedKode === j.kode
                        const jumlah = rincianDuplikat[j.kode]?.baris ?? 0
                        const persen = totalBidang > 0 ? (jumlah / totalBidang) * 100 : 0
                        return (
                          <tr key={j.kode} className="border-t border-slate-100 text-slate-600">
                            <td className="py-1">
                              <button
                                type="button"
                                onClick={() => pilihKode(j.kode)}
                                title={`Klik untuk menampilkan ${j.nama} di peta`}
                                className={`flex items-center gap-1.5 px-1.5 -mx-1.5 rounded hover:bg-slate-200/70 ${aktif ? 'bg-blue-100 text-blue-700 font-semibold' : 'font-medium'}`}
                              >
                                <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: j.warna }} />
                                {j.nama}
                              </button>
                            </td>
                            <td className="py-1 text-right whitespace-nowrap font-semibold text-slate-800">
                              {formatNumber(jumlah)}
                              <span className="text-[10px] font-normal text-slate-400 tabular-nums">({formatPercent(persen, 1)})</span>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                  <p className="text-[10px] text-slate-400 mt-1">Persentase = jumlah bidang &divide; total bidang.</p>
                </div>
              )}
            </li>
          )}
        </ul>
        </div>

      {/* Bukan expand/collapse lagi — langsung navigasi ke halaman Project
          (ImporData.jsx), tempat rincian per project/dataset bisa dilihat. */}
      <a
        href="/admin/impor-data"
        className="text-xs text-blue-600 font-medium flex items-center gap-0.5 hover:underline mt-auto pt-1"
      >
       
      </a>
    </div>
  )
}


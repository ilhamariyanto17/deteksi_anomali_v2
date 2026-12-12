import { useEffect, useMemo, useState } from 'react'
import { CheckCircle2, AlertTriangle, Download } from 'lucide-react'
import InfoTip from '../../components/InfoTip.jsx'
import { formatNumber } from '../../utils/format.js'
import { landis, klasifikasi } from './hitung.js'
import {
  JENIS, LABEL_JENIS, KELAS, URUT_KELAS, WARNA_KELAS, BADGE_KELAS, ATURAN, VERSI_ATURAN, kelasJenis,
} from './kelas.js'

/** Tampilan Proses & Hasil "Validasi dengan hasil ArcGIS" (prototipe v7, Metode 1). */

const PS = 20 // baris per halaman daftar persil
const KAT = { a: 'Keduanya anomali', b: 'Hanya sistem', c: 'Hanya ArcGIS' }
const WARNA = { a: '#2563eb', b: '#94a3b8', c: '#d97706' }
const STATUS_KOSONG = { noarc: 'Kolom ArcGIS belum tersedia', nosys: 'Kolom sistem tidak ada' }

const Dash = () => <span className="text-slate-300">—</span>
const nilai = (x) => (x == null ? <Dash /> : formatNumber(x))
const f3 = (v) => (v == null ? <Dash /> : v.toLocaleString('id-ID', { minimumFractionDigits: 3, maximumFractionDigits: 3 }))
const fp = (v) => (v == null ? <Dash /> : `${(v * 100).toLocaleString('id-ID', { maximumFractionDigits: v > 0.999 && v < 1 ? 2 : 1 })}%`)

export function unduhCsv(nama, header, rows) {
  const esc = (v) => { const s = v == null ? '' : String(v); return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s }
  const txt = `﻿${[header, ...rows].map((r) => r.map(esc).join(',')).join('\n')}`
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([txt], { type: 'text/csv;charset=utf-8' }))
  a.download = nama
  document.body.appendChild(a)
  a.click()
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove() }, 1000)
}

export function Kartu({ judul, tip, aksi, children }) {
  return (
    <div className="card p-5 space-y-3">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <h2 className="font-semibold text-slate-900 text-base">{judul}{tip && <InfoTip teks={tip} />}</h2>
        {aksi}
      </div>
      {children}
    </div>
  )
}

const Tombol = ({ children, ...p }) => (
  <button type="button" {...p} className="inline-flex items-center gap-1.5 text-xs font-medium border border-slate-300 bg-white rounded-lg px-3 py-2 text-slate-700 hover:bg-slate-50 disabled:opacity-45 disabled:cursor-not-allowed">{children}</button>
)

const Kpi = ({ label, tip, nilai: v, sub, warna }) => (
  <div className="card p-4">
    <p className="text-xs text-slate-500">{label}{tip && <InfoTip teks={tip} />}</p>
    <p className="text-2xl font-bold text-slate-900 mt-1" style={warna ? { color: warna } : undefined}>{v}</p>
    {sub && <p className="text-xs text-slate-500 mt-0.5">{sub}</p>}
  </div>
)

const Lencana = ({ kelas, label, title }) => (
  <span title={title} className={`inline-flex px-2 py-0.5 rounded-md text-[11px] font-medium whitespace-nowrap ${BADGE_KELAS[kelas] || BADGE_KELAS.belum}`}>{label}</span>
)
const LencanaKelas = ({ k }) => (k ? <Lencana kelas={k.kelas} label={k.label} title={`${k.label}${k.sub ? ` · ${k.sub}` : ''} · dasar: ${k.dasar || '-'}`} /> : <Dash />)

const nibTampil = (p, k) => p[k.nib] || `(ID ${String(p[k.id] || '').slice(0, 8)}…)`

function Halaman({ total, halaman, setHalaman }) {
  const maks = Math.max(1, Math.ceil(total / PS))
  return (
    <div className="flex items-center gap-2">
      <Tombol disabled={halaman <= 1} onClick={() => setHalaman(halaman - 1)}>‹ Sebelumnya</Tombol>
      <Tombol disabled={halaman >= maks} onClick={() => setHalaman(halaman + 1)}>Berikutnya ›</Tombol>
      <span className="ml-auto text-xs text-slate-500">{formatNumber(total)} persil · halaman {halaman} dari {maks}</span>
    </div>
  )
}

const Select = (p) => <select {...p} className="h-9 text-sm border border-slate-300 rounded-lg px-2.5 bg-white" />

/* ------------------------------------------------------------------ Proses */

export function RingkasanProses({ hasil, d1, ds3, sistemLabel, sama }) {
  const Ok = ({ ok }) => (ok ? <CheckCircle2 size={14} className="text-emerald-600 shrink-0 mt-0.5" /> : <AlertTriangle size={14} className="text-amber-500 shrink-0 mt-0.5" />)
  const tanpaArc = hasil.per.filter((o) => o.status === 'noarc').map((o) => o.l)
  const q = hasil.q1
  return (
    <Kartu judul="Ringkasan pemrosesan">
      <ul className="space-y-2 text-sm text-slate-700 divide-y divide-slate-100 [&>li]:pt-2 first:[&>li]:pt-0">
        <li className="flex gap-2"><Ok ok /> <span>Berkas (1): <span className="font-mono text-[13px]">{d1.nama}</span> · {formatNumber(q.n)} persil <span className="text-slate-400">({sistemLabel})</span></span></li>
        <li className="flex gap-2"><Ok ok /> <span>Berkas (2): <span className="font-mono text-[13px]">{ds3.nama}</span> · {formatNumber(hasil.q3.n)} persil{sama && <span className="text-slate-400"> (berkas yang sama dengan (1): kolom sistem dibaca dari (1), kolom v_ dari (2))</span>}</span></li>
        <li className="flex gap-2"><Ok ok={!hasil.hanya1 && !hasil.hanya3} /> <span>{formatNumber(hasil.pasang)} persil berpasangan
          {hasil.hanya1 > 0 && ` · ${formatNumber(hasil.hanya1)} hanya di berkas (1)`}
          {hasil.hanya3 > 0 && ` · ${formatNumber(hasil.hanya3)} hanya di berkas (2)`}
          {q.ganda > 0 && ` · ${formatNumber(q.ganda)} kunci ganda di (1)`}</span></li>
        <li className="flex gap-2"><Ok ok={q.tanpaNib === 0} /> <span>Kunci pencocokan: <b>{hasil.k.kode || 'kode wilayah'} + {hasil.k.nib || 'NIB'}</b>; bila NIB kosong dipakai <b>{hasil.k.id || 'ID'}</b>.
          {' '}NIB tidak unik dalam satu kecamatan: {formatNumber(q.nibUnik)} nilai NIB untuk {formatNumber(q.n)} persil, {formatNumber(q.nibAntarKel)} NIB muncul di lebih dari satu kelurahan. {formatNumber(q.tanpaNib)} persil tanpa NIB.</span></li>
        <li className="flex gap-2"><Ok ok={!tanpaArc.length} /> <span>{tanpaArc.length ? `Kolom ArcGIS belum tersedia untuk: ${tanpaArc.join(', ')}` : 'Semua jenis punya kolom ArcGIS'}</span></li>
      </ul>
    </Kartu>
  )
}

/* ------------------------------------------------------------------ Hasil: kesesuaian */

export function HasilKesesuaian({ hasil, d1, ds3, sama, namaSistem }) {
  const per = hasil.per
  const dihitung = per.filter((o) => o.status === 'ok')
  const [fJ, setFJ] = useState('')
  const [fK, setFK] = useState('b')
  const [hal, setHal] = useState(1)
  useEffect(() => {
    const pilih = dihitung.find((o) => o.j === 'non_bidang') || dihitung.find((o) => o.b + o.c > 0) || dihitung[0]
    setFJ(pilih ? pilih.j : '')
    setFK(pilih && !pilih.b && pilih.c ? 'c' : 'b')
    setHal(1)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasil])

  const sel = dihitung.find((o) => o.j === fJ) || dihitung[0]
  const list = sel ? sel.list[fK] || [] : []
  const halMaks = Math.max(1, Math.ceil(list.length / PS))
  const h = Math.min(hal, halMaks)
  const k = hasil.k
  const kelK = k.kel
  const ketK = d1.fields.find((f) => /^KETERANGAN$/i.test(f))
  const sgK = d1.fields.find((f) => /^SUMBER_GEOM$/i.test(f))
  const catPT = per.find((o) => o.j === 'potong_tahu' && o.status === 'ok' && o.dikecualikan)
  const kelasUntuk = (p) => (sel ? kelasJenis(sel.j, ketK ? p[ketK] : '', sgK ? p[sgK] : '') : null)

  const csvTabel = () => unduhCsv('validasi_arcgis_per_jenis.csv',
    ['jenis', 'kolom_sistem', 'kolom_arcgis', 'status', 'dibandingkan', 'dikecualikan_kosong', 'keduanya', 'hanya_sistem', 'hanya_arcgis', 'keduanya_bukan', 'kesepakatan', 'kappa', 'presisi', 'recall', 'f1'],
    per.map((o) => [o.l, o.sys, o.arc, o.status === 'ok' ? 'dihitung' : STATUS_KOSONG[o.status], o.n, o.dikecualikan, o.a, o.b, o.c, o.d, o.po, o.kappa, o.P, o.R, o.F].map((v) => (v == null ? '' : v))))
  const csvDaftar = () => unduhCsv(`validasi_arcgis_${sel.j}_${fK}.csv`,
    ['kunci', 'nib', 'kelurahan', 'id', 'nilai_sistem', 'nilai_arcgis', 'kategori', 'keterangan', 'penanganan'],
    list.map(([ia, ib]) => {
      const p = d1.rows[ia]
      return [`${k.kode ? p[k.kode] : ''}|${p[k.nib] ?? ''}`, p[k.nib], kelK ? p[kelK] : '', p[k.id], p[sel.sys], ds3.rows[ib][sel.arc], KAT[fK], ketK ? p[ketK] : '', kelasUntuk(p)?.label]
    }))

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <span className="text-[13px] text-slate-500">Populasi · berkas (1) <span className="font-mono">{namaSistem}</span> vs (2) <span className="font-mono">{ds3.nama}</span> · ArcGIS sebagai acuan</span>
        <Tombol onClick={csvTabel}><Download size={13} /> Unduh tabel (CSV)</Tombol>
      </div>
      {sama && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 text-amber-800 text-xs px-3 py-2.5">
          Uji: berkas (1) dan (2) adalah berkas yang sama. Kolom sistem dibaca dari (1) dan kolom v_ dari (2), jadi perbandingan tetap bermakna.
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Kpi label="Persil berpasangan" nilai={formatNumber(hasil.pasang)} sub={hasil.hanya1 || hasil.hanya3 ? `${formatNumber(hasil.hanya1)} hanya di (1) · ${formatNumber(hasil.hanya3)} hanya di (2)` : 'semua persil berpasangan'} />
        <Kpi label="Jenis yang dapat dibandingkan" nilai={<>{dihitung.length} <small className="text-sm font-normal text-slate-500">dari 7</small></>} sub={`${per.filter((o) => o.status === 'noarc').length} jenis menunggu kolom ArcGIS`} />
        <Kpi label="Persil tanpa NIB" tip="Dicocokkan memakai ID." nilai={formatNumber(hasil.q1.tanpaNib)} sub="di berkas (1)" />
        <Kpi label="NIB di lebih dari satu kelurahan" tip="NIB 5 digit tidak unik dalam satu kecamatan, karena itu kunci memakai kode wilayah + NIB." nilai={formatNumber(hasil.q1.nibAntarKel)} sub={`dari ${formatNumber(hasil.q1.nibUnik)} nilai NIB`} />
      </div>

      <Kartu judul="Kesesuaian per jenis anomali">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="text-slate-500">
              <tr className="text-right">
                <th className="text-left px-2 py-2">Jenis anomali</th>
                <th className="px-2 py-2">Dibandingkan</th>
                <th className="px-2 py-2">Keduanya anomali</th>
                <th className="px-2 py-2">Hanya sistem</th>
                <th className="px-2 py-2">Hanya ArcGIS</th>
                <th className="px-2 py-2">Keduanya bukan</th>
                <th className="px-2 py-2">Kesepakatan</th>
                <th className="px-2 py-2">Kappa<InfoTip teks="Cohen κ. Keterangan kekuatan kesepakatan memakai skala Landis & Koch (1977)." /></th>
                <th className="px-2 py-2">Presisi<InfoTip teks="Keduanya ÷ (Keduanya + Hanya sistem): bagian tanda sistem yang juga ditandai ArcGIS." /></th>
                <th className="px-2 py-2">Recall<InfoTip teks="Keduanya ÷ (Keduanya + Hanya ArcGIS): bagian tanda ArcGIS yang juga ditandai sistem." kanan /></th>
                <th className="px-2 py-2">F1</th>
                <th className="text-left px-2 py-2">Status</th>
              </tr>
            </thead>
            <tbody>
              {per.map((o) => (o.status !== 'ok' ? (
                <tr key={o.j} className="border-t border-slate-100">
                  <td className="px-2 py-2.5"><b className="text-slate-900">{o.l}</b><div className="text-slate-400"></div></td>
                  <td className="px-2 py-2.5 text-right text-slate-400">{o.nSys != null ? `${formatNumber(o.nSys)} tanda sistem` : <Dash />}</td>
                  {Array.from({ length: 9 }).map((_, i) => <td key={i} className="px-2 py-2.5 text-right"><Dash /></td>)}
                  <td className="px-2 py-2.5"><span className="inline-block rounded-md bg-amber-100 text-amber-800 text-[11px] font-medium px-2 py-1 leading-snug">{STATUS_KOSONG[o.status]}</span></td>
                </tr>
              ) : (
                <tr key={o.j} className="border-t border-slate-100 text-right">
                  <td className="px-2 py-2.5 text-left"><b className="text-slate-900">{o.l}</b><div className="text-slate-400"></div></td>
                  <td className="px-2 py-2.5">{formatNumber(o.n)}{o.dikecualikan > 0 && <div className="text-slate-400">{formatNumber(o.dikecualikan)} dikecualikan*</div>}</td>
                  <td className="px-2 py-2.5">{formatNumber(o.a)}</td>
                  <td className="px-2 py-2.5">{formatNumber(o.b)}</td>
                  <td className="px-2 py-2.5">{formatNumber(o.c)}</td>
                  <td className="px-2 py-2.5">{formatNumber(o.d)}</td>
                  <td className="px-2 py-2.5">{fp(o.po)}</td>
                  <td className="px-2 py-2.5"><b>{f3(o.kappa)}</b><div className="text-slate-400">{landis(o.kappa)}</div></td>
                  <td className="px-2 py-2.5">{f3(o.P)}</td>
                  <td className="px-2 py-2.5">{f3(o.R)}</td>
                  <td className="px-2 py-2.5">{f3(o.F)}</td>
                  <td className="px-2 py-2.5 text-left"><span className="inline-block rounded-full bg-blue-50 text-blue-700 text-[11px] font-medium px-2 py-0.5">Dihitung</span></td>
                </tr>
              )))}
            </tbody>
          </table>
        </div>
        <p className="text-[11px] text-slate-400">
          {catPT
            ? `* Potong tahu: hanya baris yang kolom sistem dan ArcGIS-nya sama-sama terisi (${formatNumber(catPT.nullS + catPT.nullKeduanya)} kosong di sistem, ${formatNumber(catPT.nullA + catPT.nullKeduanya)} kosong di ArcGIS). Ukuran tidak digabung lintas jenis.`
            : 'Ukuran tidak digabung lintas jenis.'}
        </p>
      </Kartu>

      <Kartu judul="Tanda anomali per jenis" tip="Panjang batang = Keduanya + Hanya sistem + Hanya ArcGIS (persil yang keduanya bukan anomali tidak digambar).">
        <div className="flex flex-wrap gap-4 text-xs text-slate-600">
          {Object.entries(KAT).map(([kk, l]) => <span key={kk} className="inline-flex items-center gap-1.5"><i className="w-2.5 h-2.5 rounded-sm" style={{ background: WARNA[kk] }} />{l}</span>)}
        </div>
        <div className="space-y-1.5">
          {per.map((o) => {
            const t = o.a + o.b + o.c
            return (
              <div key={o.j} className="grid grid-cols-[170px_1fr_60px] sm:grid-cols-[220px_1fr_70px] items-center gap-3 text-xs">
                <span className="text-slate-700">{o.l}</span>
                <div className="flex h-5 rounded overflow-hidden bg-slate-50">
                  {o.status !== 'ok'
                    ? <span className="w-full text-center text-[11px] leading-5 text-slate-400">kolom ArcGIS belum tersedia</span>
                    : t ? Object.keys(KAT).map((kk) => (o[kk] ? (
                      <span key={kk} title={`${KAT[kk]}: ${formatNumber(o[kk])}`} className="text-[11px] leading-5 text-white text-center overflow-hidden" style={{ width: `${(o[kk] / t) * 100}%`, background: WARNA[kk] }}>{o[kk] / t > 0.08 ? formatNumber(o[kk]) : ''}</span>
                    ) : null))
                      : <span className="w-full text-center text-[11px] leading-5 text-slate-400">tidak ada tanda</span>}
                </div>
                <span className="text-right text-slate-500">{o.status === 'ok' ? formatNumber(t) : ''}</span>
              </div>
            )
          })}
        </div>
      </Kartu>

      {dihitung.length > 0 && (
        <details className="card px-5 py-3 text-sm">
          <summary className="cursor-pointer text-slate-600">Lihat per kelurahan</summary>
          <div className="overflow-x-auto mt-3">
            <table className="w-full text-xs">
              <thead className="text-slate-500"><tr><th className="text-left px-2 py-1.5">Jenis</th><th className="text-left px-2 py-1.5">Kelurahan</th><th className="text-right px-2 py-1.5">Keduanya</th><th className="text-right px-2 py-1.5">Hanya sistem</th><th className="text-right px-2 py-1.5">Hanya ArcGIS</th></tr></thead>
              <tbody>
                {dihitung.map((o) => {
                  const baris = Object.entries(o.kel).sort()
                  if (!baris.length) return <tr key={o.j} className="border-t border-slate-100"><td className="px-2 py-1.5 font-semibold">{o.l}</td><td colSpan={4} className="px-2 py-1.5 text-slate-400">tidak ada tanda</td></tr>
                  return baris.map(([kk, r], i) => (
                    <tr key={`${o.j}-${kk}`} className="border-t border-slate-100">
                      {i === 0 && <td rowSpan={baris.length} className="px-2 py-1.5 font-semibold align-top">{o.l}</td>}
                      <td className="px-2 py-1.5">{kk}</td>
                      <td className="px-2 py-1.5 text-right">{formatNumber(r.a)}</td>
                      <td className="px-2 py-1.5 text-right">{formatNumber(r.b)}</td>
                      <td className="px-2 py-1.5 text-right">{formatNumber(r.c)}</td>
                    </tr>
                  ))
                })}
              </tbody>
            </table>
          </div>
        </details>
      )}

      {sel && (
        <Kartu
          judul="Daftar persil"
          aksi={(
            <div className="flex items-center gap-2 flex-wrap">
              <Select value={sel.j} onChange={(e) => { setFJ(e.target.value); setHal(1) }}>
                {dihitung.map((o) => <option key={o.j} value={o.j}>{o.l}</option>)}
              </Select>
              <Select value={fK} onChange={(e) => { setFK(e.target.value); setHal(1) }}>
                {Object.entries(KAT).map(([kk, l]) => <option key={kk} value={kk}>{l} ({formatNumber(sel[kk])})</option>)}
              </Select>
              <Tombol disabled={!list.length} onClick={csvDaftar}><Download size={13} /> Unduh daftar (CSV)</Tombol>
            </div>
          )}
        >
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="text-slate-500"><tr className="text-left"><th className="px-2 py-2">NIB</th><th className="px-2 py-2">Kelurahan</th><th className="px-2 py-2">{sel.sys}</th><th className="px-2 py-2">{sel.arc}</th><th className="px-2 py-2">Keterangan</th><th className="px-2 py-2">Penanganan</th></tr></thead>
              <tbody>
                {list.slice((h - 1) * PS, h * PS).map(([ia, ib]) => {
                  const p = d1.rows[ia]
                  return (
                    <tr key={`${ia}-${ib}`} className="border-t border-slate-100">
                      <td className="px-2 py-2 font-mono">{nibTampil(p, k)}</td>
                      <td className="px-2 py-2">{kelK ? p[kelK] : '—'}</td>
                      <td className="px-2 py-2">{String(p[sel.sys] ?? '')}</td>
                      <td className="px-2 py-2">{String(ds3.rows[ib][sel.arc] ?? '')}</td>
                      <td className="px-2 py-2 max-w-[260px]">{ketK ? p[ketK] || '' : ''}</td>
                      <td className="px-2 py-2"><LencanaKelas k={kelasUntuk(p)} /></td>
                    </tr>
                  )
                })}
                {!list.length && <tr><td colSpan={6} className="px-2 py-6 text-center text-slate-400">Tidak ada persil pada kategori ini.</td></tr>}
              </tbody>
            </table>
          </div>
          <Halaman total={list.length} halaman={h} setHalaman={setHal} />
        </Kartu>
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ Hasil: klasifikasi penanganan */

const RING = [['cek', 'Perlu dicek Kantah'], ['cleansing', 'Cukup cleansing'], ['geser', 'Cukup digeser'], ['belum', 'Belum ada dasar klasifikasi'], ['tanpa', 'Tanpa anomali']]

export function HasilKlasifikasi({ d1, arc, namaSistem }) {
  const R = useMemo(() => klasifikasi(d1, arc), [d1, arc])
  const [fK, setFK] = useState('cek')
  const [fKel, setFKel] = useState('')
  const [hal, setHal] = useState(1)
  const B = R.bidang
  const k = useMemo(() => ({ nib: d1.fields.find((f) => /^NIB$/i.test(f)) || d1.fields.find((f) => /nib/i.test(f)) || '', id: d1.fields.find((f) => /^ID$/i.test(f)) || '' }), [d1])
  const lst = useMemo(() => {
    const out = []
    R.baris.forEach((b, i) => { if (b.r === fK && (!fKel || String(d1.rows[i][R.kelK]) === fKel)) out.push(i) })
    return out
  }, [R, fK, fKel, d1])
  const h = Math.min(hal, Math.max(1, Math.ceil(lst.length / PS)))
  const Kosong = <Dash />

  const csv = () => unduhCsv('klasifikasi_penanganan_per_persil.csv',
    ['nib', 'kelurahan', 'id', 'ringkas_persil', ...JENIS.map(([j]) => `kelas_${j}`), 'konflik_label_og', 'keterangan', 'sumber_geom'],
    R.baris.map((b, i) => {
      const p = d1.rows[i]
      const by = Object.fromEntries(b.L.map((x) => [x.jenis, x]))
      return [p[k.nib], R.kelK ? p[R.kelK] : '', p[k.id], (RING.find(([x]) => x === b.r) || [])[1],
        ...JENIS.map(([j]) => (by[j] ? by[j].label + (by[j].sub && j !== 'overlap_gap' ? ` (${by[j].sub})` : '') : '')),
        b.L.some((x) => x.konflik) ? 'ya' : '', R.kol.ket ? p[R.kol.ket] : '', R.kol.sg ? p[R.kol.sg] : '']
    }))

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <span className="text-[13px] text-slate-500">Berkas (1) <span className="font-mono">{namaSistem}</span> · dasar: {R.kol.ket || 'KETERANGAN tidak ada'} + {R.kol.sg || 'SUMBER_GEOM tidak ada'}<InfoTip teks={`Aturan draf ${VERSI_ATURAN}, diturunkan dari kajian Cipedes 30 Nov 2026; belum ketentuan ATR/BPN.`} /></span>
        <Tombol onClick={csv}><Download size={13} /> Unduh per persil (CSV)</Tombol>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Kpi label="Perlu dicek Kantah" tip={`Persil dengan minimal satu anomali berkelas "perlu dicek Kantah". Tanpa non bidang: ${formatNumber(B.cekTanpaNb)} persil.`} nilai={formatNumber(B.cek)} warna={WARNA_KELAS.cek} sub={`tanpa non bidang: ${formatNumber(B.cekTanpaNb)}`} />
        <Kpi label="Cukup cleansing" nilai={formatNumber(B.cleansing)} warna={WARNA_KELAS.cleansing} sub="hanya overlap/gap otomatis" />
        <Kpi label="Cukup digeser" nilai={formatNumber(B.geser)} warna={WARNA_KELAS.geser} sub={`sistematik; ${formatNumber(B.geserJugaCleansing)} juga perlu cleansing`} />
        <Kpi label="Belum ada dasar klasifikasi" nilai={formatNumber(B.belum)} warna="#64748b" sub={`hanya Luas SU / Di Luar ADM · ${formatNumber(B.tanpa)} tanpa anomali`} />
      </div>

      <Kartu judul="Per jenis anomali">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="text-slate-500"><tr className="text-right"><th className="text-left px-2 py-2">Jenis anomali</th><th className="px-2 py-2">Persil</th><th className="px-2 py-2">Perlu dicek Kantah</th><th className="px-2 py-2">Bisa diatasi cleansing</th><th className="px-2 py-2">Bisa digeser</th><th className="px-2 py-2">Belum ada dasar</th><th className="text-left px-2 py-2">Rincian</th><th className="px-2 py-2 w-[18%]" /></tr></thead>
            <tbody>
              {JENIS.map(([j, l]) => {
                const s = R.per[j]
                const rinci = []
                if (j === 'overlap_gap') {
                  if (s.konflik) rinci.push(`${formatNumber(s.konflik)} label KETERANGAN ≠ SUMBER_GEOM`)
                  if (s.tanpaLabel) rinci.push(`${formatNumber(s.tanpaLabel)} ber-SUMBER_GEOM "tanpa label (cleansing)", kelas dari KETERANGAN`)
                }
                if (j === 'shift' && s.n) rinci.push(`sistematik ${formatNumber(s.geser)} · non-sistematik ${formatNumber(s.cek)}`)
                if (['luas_tidak_wajar', 'non_bidang', 'potong_tahu'].includes(j)) Object.entries(s.sub).sort((a, b) => b[1] - a[1]).forEach(([t, c]) => rinci.push(`${t} ${formatNumber(c)}`))
                if (j === 'non_bidang') rinci.push(R.arc ? `ArcGIS (${R.arc.kol}) menandai ${formatNumber(s.arcYa)}, tidak menandai ${formatNumber(s.arcTidak)}` : 'konfirmasi ArcGIS: unggah berkas (2)')
                if (!R.kol[j]) rinci.push('kolom jenis tidak ada di berkas')
                return (
                  <tr key={j} className="border-t border-slate-100 text-right align-top">
                    <td className="px-2 py-2.5 text-left font-semibold text-slate-900">{l}</td>
                    <td className="px-2 py-2.5">{formatNumber(s.n)}</td>
                    {['cek', 'cleansing', 'geser', 'belum'].map((kk) => <td key={kk} className="px-2 py-2.5">{s[kk] ? formatNumber(s[kk]) : Kosong}</td>)}
                    <td className="px-2 py-2.5 text-left text-slate-600">{rinci.map((t, i) => <div key={i}>{t}</div>)}</td>
                    <td className="px-2 py-2.5">
                      {s.n > 0 && (
                        <div className="flex h-4 rounded overflow-hidden bg-slate-50">
                          {URUT_KELAS.map((kk) => (s[kk] ? <span key={kk} title={`${KELAS[kk]}: ${formatNumber(s[kk])}`} className="text-[10px] leading-4 text-white text-center overflow-hidden" style={{ width: `${(s[kk] / s.n) * 100}%`, background: WARNA_KELAS[kk] }}>{s[kk] / s.n > 0.15 ? formatNumber(s[kk]) : ''}</span> : null))}
                        </div>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap gap-4 text-xs text-slate-600">
          {URUT_KELAS.map((kk) => <span key={kk} className="inline-flex items-center gap-1.5"><i className="w-2.5 h-2.5 rounded-sm" style={{ background: WARNA_KELAS[kk] }} />{KELAS[kk]}</span>)}
        </div>
        <p className="text-[11px] text-slate-400">Satu persil bisa punya beberapa jenis anomali. &quot;tanpa label (cleansing)&quot; berarti tidak berlabel overlap/gap, bukan &quot;bisa cleansing&quot;.</p>
      </Kartu>

      <details className="card px-5 py-3 text-sm">
        <summary className="cursor-pointer text-slate-600">Lihat per kelurahan</summary>
        <div className="overflow-x-auto mt-3">
          <table className="w-full text-xs">
            <thead className="text-slate-500"><tr className="text-right"><th className="text-left px-2 py-1.5">Kelurahan</th><th className="px-2 py-1.5">Persil</th>{RING.map(([, l]) => <th key={l} className="px-2 py-1.5">{l}</th>)}</tr></thead>
            <tbody>
              {Object.entries(R.perKel).sort().map(([kk, r]) => (
                <tr key={kk} className="border-t border-slate-100 text-right"><td className="px-2 py-1.5 text-left">{kk}</td><td className="px-2 py-1.5">{formatNumber(r.n)}</td>{RING.map(([x]) => <td key={x} className="px-2 py-1.5">{formatNumber(r[x])}</td>)}</tr>
              ))}
              <tr className="border-t border-slate-300 text-right font-semibold"><td className="px-2 py-1.5 text-left">Jumlah</td><td className="px-2 py-1.5">{formatNumber(R.n)}</td>{RING.map(([x]) => <td key={x} className="px-2 py-1.5">{formatNumber(B[x])}</td>)}</tr>
            </tbody>
          </table>
        </div>
      </details>

      <Kartu
        judul="Daftar persil"
        aksi={(
          <div className="flex items-center gap-2 flex-wrap">
            <Select value={fK} onChange={(e) => { setFK(e.target.value); setHal(1) }}>
              {RING.slice(0, 4).map(([x, l]) => <option key={x} value={x}>{l} ({formatNumber(B[x])})</option>)}
            </Select>
            {R.kelK && (
              <Select value={fKel} onChange={(e) => { setFKel(e.target.value); setHal(1) }}>
                <option value="">Semua kelurahan</option>
                {Object.keys(R.perKel).sort().map((kk) => <option key={kk}>{kk}</option>)}
              </Select>
            )}
          </div>
        )}
      >
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="text-slate-500"><tr className="text-left"><th className="px-2 py-2">NIB</th><th className="px-2 py-2">Kelurahan</th><th className="px-2 py-2">Anomali dan penanganan</th><th className="px-2 py-2">Keterangan</th></tr></thead>
            <tbody>
              {lst.slice((h - 1) * PS, h * PS).map((i) => {
                const p = d1.rows[i]
                const b = R.baris[i]
                return (
                  <tr key={i} className="border-t border-slate-100 align-top">
                    <td className="px-2 py-2 font-mono">{p[k.nib] || '(tanpa NIB)'}</td>
                    <td className="px-2 py-2">{R.kelK ? p[R.kelK] : ''}</td>
                    <td className="px-2 py-2 space-y-1">
                      {b.L.map((x) => (
                        <div key={x.jenis}><span className="text-slate-500">{LABEL_JENIS[x.jenis]}:</span> <LencanaKelas k={x} />{x.sub && x.jenis !== 'overlap_gap' && <span className="text-slate-400"> {x.sub}</span>}{x.konflik && <span className="ml-1 text-amber-700">label berbeda</span>}</div>
                      ))}
                    </td>
                    <td className="px-2 py-2 max-w-[280px]">{R.kol.ket ? p[R.kol.ket] || '' : ''}{R.kol.sg && <div className="text-slate-400">{p[R.kol.sg]}</div>}</td>
                  </tr>
                )
              })}
              {!lst.length && <tr><td colSpan={4} className="px-2 py-6 text-center text-slate-400">Tidak ada persil.</td></tr>}
            </tbody>
          </table>
        </div>
        <Halaman total={lst.length} halaman={h} setHalaman={setHal} />
      </Kartu>

      <details className="card px-5 py-3 text-sm">
        <summary className="cursor-pointer text-slate-600">Aturan klasifikasi (draf {VERSI_ATURAN})</summary>
        <div className="overflow-x-auto mt-3">
          <table className="w-full text-xs">
            <thead className="text-slate-500"><tr className="text-left"><th className="px-2 py-1.5">Jenis anomali</th><th className="px-2 py-1.5">Kelas</th><th className="px-2 py-1.5">Dasar</th></tr></thead>
            <tbody>{ATURAN.map(([j, kl, d]) => <tr key={`${j}-${kl}`} className="border-t border-slate-100"><td className="px-2 py-1.5 font-medium">{j}</td><td className="px-2 py-1.5">{kl}</td><td className="px-2 py-1.5 text-slate-600">{d}</td></tr>)}</tbody>
          </table>
        </div>
      </details>
    </div>
  )
}

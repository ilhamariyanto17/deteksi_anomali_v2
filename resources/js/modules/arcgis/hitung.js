// Logika murni (tanpa React) untuk "Validasi dengan hasil ArcGIS" — mengikuti prototipe v7 (Metode 1):
// berkas (1) anomali sebelum cleansing (kolom sistem) dibandingkan dengan berkas (3) hasil ArcGIS (kolom v_),
// seluruh populasi. Kunci pencocokan KODEWILAYA+NIB; bila NIB kosong dipakai ID; bila tak ada kode wilayah
// dipakai KELURAHAN+NIB.
import { JENIS, isYa, isNull, kelasBaris, ringkasBidang } from './kelas.js'

export { JENIS }

const bersih = (v) => (v == null ? '' : String(v).trim())
const cari = (fields, res) => { for (const re of res) { const f = fields.find((x) => re.test(x)); if (f) return f } return '' }
const cariCI = (fields, nama) => fields.find((f) => f.toUpperCase() === nama.toUpperCase()) || ''

/** Kolom kunci berkas: { kode, nib, id, kel }. */
export function kolomKunci(fields) {
  return {
    kode: cari(fields, [/^KODEWILAYA/i, /^kode_?wil/i, /^kd_?wil/i]),
    nib: cari(fields, [/^NIB$/i, /nib/i]),
    id: cari(fields, [/^ID$/i, /^id_?persil$/i]),
    kel: cari(fields, [/^KELURAHAN$/i, /^DESA$/i, /kelurahan|desa/i]),
  }
}

export function kunciBaris(p, k) {
  const nib = bersih(p[k.nib])
  if (nib) return `${k.kode ? bersih(p[k.kode]) : k.kel ? bersih(p[k.kel]).toUpperCase() : ''}|${nib}`
  const id = bersih(p[k.id])
  return id ? `ID:${id}` : ''
}

/** Indeks kunci -> nomor baris + catatan mutu data. `ds` = { rows (array objek), fields }. */
export function indeks(ds) {
  const k = kolomKunci(ds.fields)
  const map = new Map()
  const nibKel = new Map()
  let tanpaNib = 0; let tanpaKunci = 0; let ganda = 0
  ds.rows.forEach((p, i) => {
    const nib = bersih(p[k.nib])
    if (!nib) tanpaNib++
    else { const s = nibKel.get(nib) || new Set(); s.add(bersih(p[k.kode]) || bersih(p[k.kel])); nibKel.set(nib, s) }
    const key = kunciBaris(p, k)
    if (!key) { tanpaKunci++; return }
    if (map.has(key)) { ganda++; return }
    map.set(key, i)
  })
  return {
    k, map,
    q: { n: ds.rows.length, tanpaNib, tanpaKunci, ganda, nibUnik: nibKel.size, nibAntarKel: [...nibKel.values()].filter((x) => x.size > 1).length },
  }
}

/** Tebakan pasangan kolom per jenis: kolom sistem di berkas (1) dan kolom v_ di berkas (3). */
export function tebakPasangan(fields1, fields3) {
  const vcols = fields3.filter((f) => /^v_/i.test(f) && !/^v_GATE/i.test(f))
  const out = {}
  JENIS.forEach(([j, , kandidat]) => {
    const sys = kandidat.map((c) => cariCI(fields1, c)).find(Boolean) || ''
    let arc = ''
    if (sys) {
      const s = sys.toUpperCase()
      arc = vcols.find((v) => v.slice(2).toUpperCase() === s)
        || vcols.find((v) => { const t = v.slice(2).toUpperCase(); return t.startsWith(s) || s.startsWith(t) }) || ''
    }
    out[j] = { sys, arc }
  })
  return out
}

export function metrik(a, b, c, d) {
  const n = a + b + c + d
  if (!n) return {}
  const po = (a + d) / n
  const pe = ((a + b) * (a + c) + (c + d) * (b + d)) / (n * n)
  const kappa = pe < 1 ? (po - pe) / (1 - pe) : null
  const P = a + b ? a / (a + b) : null
  const R = a + c ? a / (a + c) : null
  const F = P != null && R != null && P + R > 0 ? (2 * P * R) / (P + R) : null
  return { n, po, kappa, P, R, F }
}
export const landis = (k) => (k == null ? '' : k > 0.8 ? 'hampir sempurna' : k > 0.6 ? 'kuat' : k > 0.4 ? 'sedang' : k > 0.2 ? 'cukup' : k > 0 ? 'lemah' : 'tidak ada kesepakatan')

/**
 * Perbandingan berkas (1) vs (3). `pasangan` = { jenis: { sys, arc } }.
 * Tiap jenis: a = keduanya anomali, b = hanya sistem, c = hanya ArcGIS, d = keduanya bukan.
 * Baris dengan nilai kosong di salah satu kolom dikecualikan (dikecualikan = nullS + nullA + nullKeduanya).
 */
export function bandingkan(ds1, ds3, pasangan) {
  const i1 = indeks(ds1)
  const i3 = indeks(ds3)
  const pas = []
  let hanya1 = 0
  for (const [key, ia] of i1.map) { const ib = i3.map.get(key); if (ib == null) hanya1++; else pas.push([ia, ib]) }
  const hanya3 = i3.map.size - pas.length
  const kel = i1.k.kel
  const per = JENIS.map(([j, l]) => {
    const m = pasangan[j] || {}
    const o = { j, l, sys: m.sys, arc: m.arc, a: 0, b: 0, c: 0, d: 0, nullS: 0, nullA: 0, nullKeduanya: 0, list: { a: [], b: [], c: [] }, kel: {} }
    if (!m.sys) { o.status = 'nosys'; return o }
    if (!m.arc) { o.status = 'noarc'; o.nSys = ds1.rows.filter((p) => isYa(p[m.sys])).length; return o }
    for (const [ia, ib] of pas) {
      const vs = ds1.rows[ia][m.sys]
      const va = ds3.rows[ib][m.arc]
      const ns = isNull(vs); const nn = isNull(va)
      if (ns || nn) { if (ns && nn) o.nullKeduanya++; else if (ns) o.nullS++; else o.nullA++; continue }
      const s = isYa(vs); const a = isYa(va)
      const cat = s && a ? 'a' : s ? 'b' : a ? 'c' : 'd'
      o[cat]++
      if (cat !== 'd') {
        o.list[cat].push([ia, ib])
        const kk = kel ? String(ds1.rows[ia][kel] || '—') : '—'
        const r = o.kel[kk] = o.kel[kk] || { a: 0, b: 0, c: 0 }
        r[cat]++
      }
    }
    o.dikecualikan = o.nullS + o.nullA + o.nullKeduanya
    Object.assign(o, metrik(o.a, o.b, o.c, o.d))
    o.status = 'ok'
    return o
  })
  return { per, pasang: pas.length, hanya1, hanya3, q1: i1.q, q3: i3.q, k: i1.k }
}

/** Apakah ArcGIS menandai non bidang pada tiap baris berkas (1): Map(indeks baris -> boolean). */
export function arcNonBidang(ds1, ds3, pasangan) {
  const m = pasangan.non_bidang
  if (!m || !m.arc) return null
  const i1 = indeks(ds1)
  const i3 = indeks(ds3)
  const out = new Map()
  for (const [key, ia] of i1.map) { const ib = i3.map.get(key); if (ib != null) out.set(ia, isYa(ds3.rows[ib][m.arc])) }
  return { kol: m.arc, map: out }
}

/** Klasifikasi penanganan seluruh persil berkas (1) — dari KETERANGAN + SUMBER_GEOM. */
export function klasifikasi(ds1, arc) {
  const kol = { ket: cariCI(ds1.fields, 'KETERANGAN'), sg: cariCI(ds1.fields, 'SUMBER_GEOM') }
  JENIS.forEach(([j, , kandidat]) => { kol[j] = kandidat.map((c) => cariCI(ds1.fields, c)).find(Boolean) || '' })
  const kelK = kolomKunci(ds1.fields).kel
  const per = {}
  JENIS.forEach(([j]) => { per[j] = { n: 0, cek: 0, cleansing: 0, geser: 0, belum: 0, sub: {}, konflik: 0, tanpaLabel: 0, arcYa: 0, arcTidak: 0 } })
  const bidang = { cek: 0, cleansing: 0, geser: 0, belum: 0, tanpa: 0, cekTanpaNb: 0, geserJugaCleansing: 0 }
  const perKel = {}
  const baris = new Array(ds1.rows.length)
  ds1.rows.forEach((p, i) => {
    const L = kelasBaris(p, kol)
    L.forEach((x) => {
      const s = per[x.jenis]
      s.n++; s[x.kelas]++
      if (x.sub && x.jenis !== 'overlap_gap') x.sub.split(/,\s*/).forEach((t) => { s.sub[t] = (s.sub[t] || 0) + 1 })
      if (x.konflik) s.konflik++
      if (x.jenis === 'overlap_gap' && x.tanpaLabel) s.tanpaLabel++
      if (x.jenis === 'non_bidang' && arc) { const v = arc.map.get(i); if (v === true) s.arcYa++; else if (v === false) s.arcTidak++ }
    })
    const r = ringkasBidang(L) || 'tanpa'
    bidang[r]++
    if (L.some((x) => x.kelas === 'cek' && x.jenis !== 'non_bidang')) bidang.cekTanpaNb++
    if (r === 'geser' && L.some((x) => x.kelas === 'cleansing')) bidang.geserJugaCleansing++
    const kk = kelK ? String(p[kelK] || '—') : '—'
    const pk = perKel[kk] = perKel[kk] || { n: 0, cek: 0, cleansing: 0, geser: 0, belum: 0, tanpa: 0 }
    pk.n++; pk[r]++
    baris[i] = { r, L }
  })
  return { kol, per, bidang, perKel, baris, arc, kelK, n: ds1.rows.length }
}

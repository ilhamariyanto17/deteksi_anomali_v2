// Snapshot hasil "Validasi dengan hasil ArcGIS" untuk disimpan ke riwayat & dibuka lagi.
// Yang disimpan hanya kolom yang dipakai perhitungan (kunci, KETERANGAN, SUMBER_GEOM, kolom jenis anomali, kolom v_),
// dalam bentuk baris posisional, supaya ukurannya kecil. Saat dibuka, hasil dihitung ulang dengan bandingkan() yang sama.
import { JENIS } from './kelas.js'
import { kolomKunci, bandingkan } from './hitung.js'

const cariCI = (fields, nama) => fields.find((f) => f.toUpperCase() === nama.toUpperCase()) || ''

function kolomBerkas1(ds, pasangan) {
  const k = kolomKunci(ds.fields)
  const s = new Set([k.kode, k.nib, k.id, k.kel, cariCI(ds.fields, 'KETERANGAN'), cariCI(ds.fields, 'SUMBER_GEOM')])
  JENIS.forEach(([j, , kandidat]) => {
    kandidat.forEach((c) => s.add(cariCI(ds.fields, c)))
    if (pasangan[j]?.sys) s.add(pasangan[j].sys)
  })
  return ds.fields.filter((f) => f && s.has(f))
}

function kolomBerkas3(ds, pasangan) {
  const k = kolomKunci(ds.fields)
  const s = new Set([k.kode, k.nib, k.id, k.kel])
  JENIS.forEach(([j]) => { if (pasangan[j]?.arc) s.add(pasangan[j].arc) })
  return ds.fields.filter((f) => f && s.has(f))
}

function ringkasBerkas(ds, fields) {
  return { nama: ds.nama, format: ds.format || '', layer: ds.layer || '', fields, rows: ds.rows.map((p) => fields.map((f) => (p[f] === undefined ? null : p[f]))) }
}

function pulihBerkas(b) {
  return { nama: b.nama, format: b.format, layers: [], layer: b.layer || '', crs: '', fields: b.fields, rows: b.rows.map((v) => { const o = {}; for (let i = 0; i < b.fields.length; i++) o[b.fields[i]] = v[i]; return o }) }
}

/** Objek snapshot yang siap di-JSON-kan. */
export function bangunSnapshot(d1, d3, pasangan) {
  return { versi: 1, pasangan, d1: ringkasBerkas(d1, kolomBerkas1(d1, pasangan)), d3: ringkasBerkas(d3, kolomBerkas3(d3, pasangan)) }
}

/** Ringkasan per jenis untuk daftar riwayat (tanpa daftar persil). */
export function ringkasanHasil(hasil) {
  return hasil.per.map((o) => ({ j: o.j, l: o.l, status: o.status, a: o.a, b: o.b, c: o.c, d: o.d, po: o.po ?? null, kappa: o.kappa ?? null }))
}

/** Dari snapshot tersimpan → { d1, d3, pasangan, hasil } (hasil dihitung ulang). */
export function pulihkanSnapshot(snap) {
  if (!snap || snap.versi !== 1 || !snap.d1 || !snap.d3) throw new Error('Format snapshot tidak dikenali.')
  const d1 = pulihBerkas(snap.d1)
  const d3 = pulihBerkas(snap.d3)
  return { d1, d3, pasangan: snap.pasangan, hasil: bandingkan(d1, d3, snap.pasangan) }
}

/** JSON → Blob gzip (bila browser mendukung CompressionStream), kalau tidak Blob JSON biasa. */
export async function kompres(obj) {
  const teks = JSON.stringify(obj)
  if (typeof CompressionStream === 'undefined') return new Blob([teks], { type: 'application/json' })
  const stream = new Blob([teks]).stream().pipeThrough(new CompressionStream('gzip'))
  return new Response(stream).blob()
}

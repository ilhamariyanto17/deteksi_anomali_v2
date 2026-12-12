// Pembaca berkas anomali untuk Validasi ArcGIS: shapefile (.zip, atau .shp + .dbf [+ .prj/.cpg]) dibaca di browser
// dengan shpjs; GeoPackage (.gpkg) dibaca atributnya oleh server (apiArcgisBacaGpkg) — tanpa menyimpan berkas.
// Hasil: { nama, format, ukuran, layers: [{nama, n}], layer, crs, fields, rows (array objek atribut), file(s) }.
import { apiArcgisBacaGpkg } from '../../api/client.js'

export const adalahGpkg = (f) => /\.gpkg$/i.test(f?.name || '')

async function bacaShapefile(files) {
  const { default: shp } = await import('shpjs')
  const arr = [...files]
  const zip = arr.find((f) => /\.zip$/i.test(f.name))
  let gj
  let nama
  if (zip) {
    gj = await shp(await zip.arrayBuffer())
    nama = zip.name
  } else {
    const ambil = (ext) => arr.find((f) => f.name.toLowerCase().endsWith(ext))
    const fShp = ambil('.shp'); const fDbf = ambil('.dbf'); const fPrj = ambil('.prj'); const fCpg = ambil('.cpg')
    if (!fShp || !fDbf) throw new Error('Pilih berkas .gpkg, .zip, atau sekaligus .shp, .shx, .dbf, dan .prj dari satu shapefile.')
    const o = { shp: await fShp.arrayBuffer(), dbf: await fDbf.arrayBuffer() }
    if (fPrj) o.prj = await fPrj.text()
    if (fCpg) o.cpg = await fCpg.text()
    gj = await shp(o)
    if (!Array.isArray(gj) && !gj.fileName) gj.fileName = fShp.name.replace(/\.shp$/i, '')
    nama = arr.map((f) => f.name).join(', ')
  }
  return { nama, format: 'Shapefile', daftar: Array.isArray(gj) ? gj : [gj], files: arr }
}

function dariLayerShp(r, idx) {
  const lyr = r.daftar[idx] || r.daftar[0]
  const fs = new Set()
  const rows = (lyr.features || []).map((f) => { const p = f.properties || {}; Object.keys(p).forEach((k) => fs.add(k)); return p })
  return {
    nama: r.nama, format: r.format, files: r.files,
    ukuran: r.files.reduce((a, f) => a + f.size, 0),
    layers: r.daftar.map((l) => ({ nama: l.fileName || 'layer', n: (l.features || []).length })),
    layer: lyr.fileName || 'layer', crs: 'dibaca dari .prj', fields: [...fs], rows,
  }
}

/** Format baru (OVERLAP, GAP, OTHER): bentuk kolom OVERLAPGAP "YA"/"TIDAK" agar perhitungan lama tetap berlaku. */
function gabungOverlapGap(ds) {
  const cari = (n) => ds.fields.find((f) => f.toUpperCase() === n)
  if (cari('OVERLAPGAP')) return
  const [o, g, x] = ['OVERLAP', 'GAP', 'OTHER'].map(cari)
  if (!o && !g && !x) return
  const nilai = (p, k) => String((k && p[k]) ?? '').trim().toUpperCase()
  const ya = (v) => ['YA', 'Y', 'YES', 'T', 'TRUE', '1', 'BENAR'].includes(v)
  // Daftar "tidak ada kondisi" sama dengan backend (ShpImportService::TEKS_KOSONG_DIANGGAP_SEHAT).
  const KOSONG = ['', '-', '0', 'TIDAK ADA', 'TIDAK_ADA', 'NONE', 'NIHIL', 'NULL', 'FALSE', 'F', 'NO', 'TIDAK', 'N']
  ds.rows = ds.rows.map((p) => {
    const lain = !KOSONG.includes(nilai(p, x))
    return { ...p, OVERLAPGAP: ya(nilai(p, o)) || ya(nilai(p, g)) || lain ? 'YA' : 'TIDAK' }
  })
  ds.fields = [...ds.fields, 'OVERLAPGAP']
}

/** Baca satu berkas anomali. `layerPilih` = nama layer (untuk berkas berlayer banyak). */
export async function bacaBerkas(files, layerPilih) {
  const arr = [...files]
  const t0 = performance.now()
  const gp = arr.find(adalahGpkg)
  let ds
  if (gp) {
    const r = await apiArcgisBacaGpkg(gp, layerPilih)
    const rows = r.rows.map((v) => { const o = {}; for (let i = 0; i < r.fields.length; i++) o[r.fields[i]] = v[i]; return o })
    ds = { nama: r.nama, format: r.format, files: arr, ukuran: gp.size, layers: r.layers, layer: r.layer, crs: r.crs, fields: r.fields, rows }
  } else {
    const r = await bacaShapefile(arr)
    const idx = Math.max(0, r.daftar.findIndex((l) => (l.fileName || 'layer') === layerPilih))
    ds = dariLayerShp(r, idx)
  }
  gabungOverlapGap(ds)
  ds.detik = (performance.now() - t0) / 1000
  return ds
}

/** Dataset dari respons server (tabel project: {dataset, fields, rows posisional}). */
export function dariTabelProject(resp) {
  const rows = resp.rows.map((v) => { const o = {}; for (let i = 0; i < resp.fields.length; i++) o[resp.fields[i]] = v[i]; return o })
  return { nama: resp.dataset?.nama || 'project', format: 'Project', layers: [], layer: '', crs: '', fields: resp.fields, rows }
}

/** Kolom tabel project (selalu sama; dipakai menampilkan pasangan kolom sebelum data project diambil). */
export const FIELD_PROJECT = ['ID', 'KODEWILAYA', 'KECAMATAN', 'KELURAHAN', 'NIB', 'KETERANGAN', 'SUMBER_GEOM', 'OVERLAPGAP', 'BATAS_ADM', 'LUAS_SU', 'LUASSERAGA', 'LU_TDK_WAJ', 'NON_BIDANG', 'BIDTDKTEPA']

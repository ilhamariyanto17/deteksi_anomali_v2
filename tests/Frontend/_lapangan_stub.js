// Backend palsu Survei Lapangan: meniru KONTRAK SurveiLapanganController/Service (tahap 6), termasuk 404 bagi non-pemilik,
// 403 per peran (middleware), 409 titik sudah dikonfirmasi, 422 aturan bisnis. Dipasang di adapter axios `http`.
import { http } from '../../resources/js/api/client.js'

export function pasangLapangan({ peran = 'surveyor', batchAktif = null } = {}) {
  const log = []
  const titik = [
    { id: 'T-00001', nib: '01.00001', jenis: 'shift', jenis_label: 'Bidang Tidak Tepat/Shift', kantah: 'Kantah Alfa', desa: 'Desa 1-A', lat: -6.9, lon: 107.52, surveyor: 'sv1', status_antrian: 'belum', durasi_detik: null },
    { id: 'T-00002', nib: '01.00002', jenis: 'luar_adm', jenis_label: 'Di Luar ADM', kantah: 'Kantah Alfa', desa: 'Desa 1-B', lat: -6.91, lon: 107.53, surveyor: 'sv1', status_antrian: 'belum', durasi_detik: null },
  ]
  const PUSAT = { x: 312756.42, y: 9236842.55 }
  const state = { hasil: {}, paksa409: false }
  const err = (cfg, status, message) => { const e = new Error('x'); e.response = { status, data: { message } }; e.config = cfg; return e }
  const resp = (cfg, data, status = 200) => ({ data, status, statusText: 'OK', headers: {}, config: cfg })
  const akses = (cfg, boleh) => { if (!boleh.includes(peran)) throw err(cfg, 403, 'Peran Anda tidak memiliki akses ke fitur ini.') }

  http.defaults.adapter = async (cfg) => {
    const u = new URL('http://x' + cfg.url); const p = u.pathname; const m = cfg.method.toUpperCase()
    const body = cfg.data ? JSON.parse(cfg.data) : undefined
    log.push({ m, p, q: Object.fromEntries(u.searchParams), body })
    let k
    if (p === '/lapangan/antrian') { akses(cfg, ['surveyor', 'koordinator', 'admin']); const items = titik.filter((t) => !u.searchParams.get('status') || t.status_antrian === u.searchParams.get('status')); return resp(cfg, { items, total: items.length }) }
    if (p === '/lapangan/antrian/progres') { akses(cfg, ['surveyor', 'koordinator', 'admin']); const sel = (a) => a.filter((t) => ['selesai', 'ragu'].includes(t.status_antrian)).length
      return resp(cfg, { per_jenis: [{ jenis: 'shift', jenis_label: 'Bidang Tidak Tepat/Shift', total: 1, selesai: sel([titik[0]]) }, { jenis: 'luar_adm', jenis_label: 'Di Luar ADM', total: 1, selesai: sel([titik[1]]) }], per_surveyor: [{ surveyor: 'sv1', total: 2, selesai: sel(titik) }] }) }
    if ((k = p.match(/^\/lapangan\/titik\/([^/]+)(?:\/(mulai|batal))?$/))) {
      const [, id, aksi] = k; const t = titik.find((x) => x.id === id)
      if (m === 'GET') akses(cfg, ['surveyor', 'koordinator', 'admin']); else akses(cfg, ['surveyor', 'admin'])
      if (!t) throw err(cfg, 404, 'Titik tidak ditemukan.')
      if (m === 'GET') return resp(cfg, { id, nib: t.nib, jenis: t.jenis, jenis_label: t.jenis_label, desa: t.desa, kecamatan: 'Kec 1', kantah: t.kantah, surveyor: 'sv1', lat: t.lat, lon: t.lon, geometry: null, pusat_peta: PUSAT, zona: 'TM-3 zona 48.2', maks_jarak_pusat_m: 2000, status_antrian: t.status_antrian, hasil: state.hasil[id] || null })
      if (peran !== 'surveyor') throw err(cfg, 404, 'Titik tidak ditemukan.')
      if (aksi === 'mulai') { if (t.status_antrian === 'belum') t.status_antrian = 'sedang'; return resp(cfg, { ok: true, status: t.status_antrian }) }
      if (aksi === 'batal') { if (t.status_antrian === 'sedang') t.status_antrian = 'belum'; return resp(cfg, { ok: true, status: t.status_antrian }) }
      if (state.hasil[id]) throw err(cfg, 409, 'Titik ini sudah dikonfirmasi dan tidak dapat diubah.')
      if (state.paksa409) throw err(cfg, 409, 'Batch survei lapangan ini sudah tidak aktif.')
      if (t.jenis === 'shift' && body.status === 'terkonfirmasi' && (body.titik_batas || []).length < 3) throw err(cfg, 422, 'Shift terkonfirmasi wajib memuat minimal 3 titik batas GNSS.')
      let pergeseran = null
      if (t.jenis === 'shift' && (body.titik_batas || []).length >= 3) {
        const n = body.titik_batas.length; const dx = body.titik_batas.reduce((s, q) => s + q.x, 0) / n - PUSAT.x; const dy = body.titik_batas.reduce((s, q) => s + q.y, 0) / n - PUSAT.y
        if (Math.hypot(dx, dy) > 2000) throw err(cfg, 422, `Koordinat titik batas berjarak ${Math.hypot(dx, dy).toFixed(0)} m dari pusat bidang di peta (batas 2000 m). Periksa sistem koordinat: TM-3 zona 48.2, urutan X (Timur) lalu Y (Utara).`)
        pergeseran = { dx: +dx.toFixed(2), dy: +dy.toFixed(2), besar: +Math.hypot(dx, dy).toFixed(2) }
      }
      state.hasil[id] = { status: body.status, titik_batas: body.titik_batas || [], akurasi: body.akurasi, pdop: body.pdop, batas_fisik: body.batas_fisik, pergeseran, letak_adm: body.letak_adm, desa_lapangan: body.desa_lapangan, dikonfirmasi_aparat: body.dikonfirmasi_aparat, catatan: body.catatan, durasi_detik: body.durasi_detik, disimpan_pada: '2026-10-26T08:00:00+07:00' }
      t.status_antrian = body.status === 'tidak_pasti' ? 'ragu' : 'selesai'; t.durasi_detik = body.durasi_detik
      return resp(cfg, { ok: true, penilaian_id: 1, status_antrian: t.status_antrian, pergeseran })
    }
    if (p === '/lapangan/rekap') { akses(cfg, ['koordinator', 'admin']); return resp(cfg, { batch_id: 'LAP-001', seed: 7, total_titik: 2, selesai: 1, per_jenis: [{ jenis: 'shift', jenis_label: 'Bidang Tidak Tepat/Shift', selesai: 1, terkonfirmasi: 0, bukan: 0, tidak_pasti: 1, tingkat_konfirmasi: null }], kontrol: { n: 0, bukan: 0, anomali: 0, tidak_pasti: 0 }, pergeseran: { dx: [], dy: [] }, letak_adm: { desa_lain: 0, melintasi: 0, di_dalam: 0, tidak_pasti: 0 }, cek_silang_kantah: null }) }
    if (p === '/sampling' && m === 'GET') { akses(cfg, ['koordinator', 'admin']); return resp(cfg, { metode: 'lapangan', seed: 20261026, jumlah_kontrol: 10, impor_kantah_tersedia: 4, jenis: [{ jenis: 'shift', jenis_label: 'Bidang Tidak Tepat/Shift', diperiksa: 'x', populasi: 900, target: 35 }, { jenis: 'luar_adm', jenis_label: 'Di Luar ADM', diperiksa: 'y', populasi: 240, target: 35 }], klaster: [], batch_aktif: batchAktif }) }
    if (p === '/sampling' && m === 'POST') {
      const sim = u.searchParams.get('simulasi') === '1'
      if (!sim && batchAktif && !body.ganti_batch_aktif) throw err(cfg, 409, `Sudah ada batch aktif (${batchAktif.id}). Kirim ganti_batch_aktif=true untuk mengarsipkannya dan membuat batch baru.`)
      return resp(cfg, { metode: 'lapangan', batch_id: sim ? null : 'LAP-002', simulasi: sim, seed: body.seed, total_titik: 80, total_kontrol: body.jumlah_kontrol, per_jenis: [{ jenis: 'shift', jenis_label: 'x', populasi: 900, target: 35, terpilih: 35, kontrol: 5 }, { jenis: 'luar_adm', jenis_label: 'y', populasi: 240, target: 35, terpilih: 35, kontrol: 5 }], klaster: [{ desa: 'Desa 1-A', shift: 20, luar_adm: 10, kontrol: 2 }], per_surveyor: [{ surveyor_id: 1, nama: 'sv1', jumlah: 40 }, { surveyor_id: 2, nama: 'sv2', jumlah: 40 }], peringatan: [] }, sim ? 200 : 201)
    }
    throw err(cfg, 404, `stub: ${m} ${p}`)
  }
  return { log, titik, state, PUSAT }
}

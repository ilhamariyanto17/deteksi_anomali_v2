// Backend palsu untuk uji frontend: meniru KONTRAK respons PenilaianKantahController, SamplingController, dan
// PenilaianKantahService (kode backend tahap 1-3), bukan server asli. Dipasang di adapter axios `http`.
import { http } from '../../resources/js/api/client.js'

const JENIS = [['overlap_gap', 'Overlap/Gap'], ['shift', 'Bidang Tidak Tepat/Shift']]

export function pasangBackend({ peran = 'penilai', batchAktif = null, penilaiLain = true } = {}) {
  const log = []
  const antrian = [
    { id: 'K-11', nib: '10.01.01.00001', jenis: 'overlap_gap', jenis_label: 'Overlap/Gap', kantah: 'Kantah Cimahi', desa: 'Cibeber', ada_su: true, penilai: 'penilai_demo1', status_antrian: 'belum', durasi_detik: null },
    { id: 'K-12', nib: '10.01.01.00002', jenis: 'shift', jenis_label: 'Bidang Tidak Tepat/Shift', kantah: 'Kantah Cimahi', desa: 'Leuwigajah', ada_su: false, penilai: 'penilai_demo1', status_antrian: 'belum', durasi_detik: null },
  ]
  const detail = (id) => ({
    id, nib: antrian.find((a) => a.id === id).nib, jenis: 'overlap_gap', jenis_label: 'Overlap/Gap',
    lokasi: { desa: 'Cibeber', kecamatan: 'Cimahi Selatan', kabkota: 'Kota Cimahi' },
    geometry: null, tetangga: { type: 'FeatureCollection', features: [] }, indikasi_ai: null,
    evidence: { luastertul_m2: 120, luaspeta_m2: 131.5 }, su_url: null, ada_su: true, klaim_lain: [],
  })
  const err = (cfg, status, message) => { const e = new Error('x'); e.response = { status, data: { message } }; e.config = cfg; return e }
  const resp = (cfg, data, status = 200) => ({ data, status, statusText: 'OK', headers: {}, config: cfg })
  const state = { nilai: {} }

  http.defaults.adapter = async (cfg) => {
    const u = new URL('http://x' + cfg.url); const p = u.pathname; const m = cfg.method.toUpperCase()
    const body = cfg.data ? JSON.parse(cfg.data) : undefined
    log.push({ m, p, q: Object.fromEntries(u.searchParams), body })
    let k
    if (p === '/penilaian/antrian') {
      if (peran === 'surveyor') throw err(cfg, 403, 'Peran Anda tidak memiliki akses ke fitur ini.')
      const items = antrian.filter((a) => !u.searchParams.get('status') || a.status_antrian === u.searchParams.get('status'))
      return resp(cfg, { items, total: items.length })
    }
    if (p === '/penilaian/antrian/progres') return resp(cfg, { per_jenis: JENIS.map(([j, l]) => ({ jenis: j, jenis_label: l, total: antrian.filter((a) => a.jenis === j).length, selesai: antrian.filter((a) => a.jenis === j && ['selesai', 'ragu'].includes(a.status_antrian)).length })), per_penilai: [{ penilai: 'penilai_demo1', total: antrian.length, selesai: antrian.filter((a) => ['selesai', 'ragu'].includes(a.status_antrian)).length }] })
    if ((k = p.match(/^\/penilaian\/klaim\/([^/]+)(?:\/(mulai|batal|nilai))?$/))) {
      const [, id, aksi] = k; const a = antrian.find((x) => x.id === id)
      if (!a) throw err(cfg, 404, 'Klaim tidak ditemukan.')
      if (!aksi) return resp(cfg, detail(id))
      if (peran !== 'penilai') throw err(cfg, 404, 'Klaim tidak ditemukan.') // koordinator/admin bukan pemilik
      if (aksi === 'mulai') { if (a.status_antrian === 'belum') a.status_antrian = 'sedang'; return resp(cfg, { ok: true, status: a.status_antrian }) }
      if (aksi === 'batal') { if (a.status_antrian === 'sedang') a.status_antrian = 'belum'; return resp(cfg, { ok: true, status: a.status_antrian }) }
      if (state.nilai[id]) throw err(cfg, 409, 'Klaim ini sudah dinilai dan tidak dapat diubah.')
      if (state.paksa409) throw err(cfg, 409, 'Batch penilaian ini sudah tidak aktif.')
      state.nilai[id] = body; a.status_antrian = body.keputusan.startsWith('ragu') ? 'ragu' : 'selesai'; a.durasi_detik = body.durasi_detik
      return resp(cfg, { ok: true, penilaian_id: 1, status_antrian: a.status_antrian })
    }
    if (p === '/penilaian/rekap') return resp(cfg, { batch_id: 'KTH-001', seed: 7, per_jenis: [{ jenis: 'overlap_gap', jenis_label: 'Overlap/Gap', sampel: 10, dinilai: 8, terkonfirmasi: 6, bukan: 2, ragu_dokumen: 0, ragu_lapangan: 0, kappa: null, n_ganda: 0, kontrol_n: 1, kontrol_anomali: 0 }], per_penilai: [], ditandai_cepat: [], ringkasan: {} })
    if (p === '/sampling' && m === 'GET') {
      if (peran === 'penilai') throw err(cfg, 403, 'Peran Anda tidak memiliki akses ke fitur ini.')
      return resp(cfg, { metode: 'kantah', seed: 20261023, target_default: 100, proporsi_kontrol: 0.1, proporsi_ganda: 0.15, kantah: ['Kantah A', 'Kantah B'],
        jenis: [{ jenis: 'overlap_gap', jenis_label: 'Overlap/Gap', populasi: 60, per_kantah: [{ kantah_id: 1, kantah: 'Kantah A', populasi: 40 }, { kantah_id: 2, kantah: 'Kantah B', populasi: 20 }] }],
        batch_aktif: batchAktif })
    }
    if (p === '/sampling' && m === 'POST') {
      const sim = u.searchParams.get('simulasi') === '1'
      if (!sim && batchAktif && !body.ganti_batch_aktif) throw err(cfg, 409, `Sudah ada batch aktif (${batchAktif.id}). Kirim ganti_batch_aktif=true untuk mengarsipkannya dan membuat batch baru.`)
      const per = { jenis: 'overlap_gap', jenis_label: 'Overlap/Gap', populasi: 60, target: body.target.overlap_gap, terpilih: 30, kontrol: 3, per_kantah: [{ kantah_id: 1, kantah: 'Kantah A', populasi: 40, terpilih: 20 }, { kantah_id: 2, kantah: 'Kantah B', populasi: 20, terpilih: 10 }] }
      return resp(cfg, { metode: 'kantah', batch_id: sim ? null : 'KTH-002', simulasi: sim, seed: body.seed, total_klaim: 30, total_kontrol: 3, total_item_ganda: 5, total_penugasan: 38, per_jenis: [per], per_penilai: [{ penilai_id: 1, nama: 'penilai_demo1', jumlah: 19 }, { penilai_id: 2, nama: 'penilai_demo2', jumlah: 19 }], peringatan: ['Overlap/Gap: contoh peringatan.'] }, sim ? 200 : 201)
    }
    throw err(cfg, 404, `stub: ${m} ${p}`)
  }
  return { log, antrian, state }
}

// Backend palsu untuk halaman Hasil (tahap 7): meniru bentuk JSON rekap Kantah/Lapangan dan GET /api/ekspor.
// Angka = angka rujukan hitungan manual yang sama dengan tests/Verifikasi/tahap7_sqlite.php.
import { http } from '../../resources/js/api/client.js'

const W = (p, lo, hi, n) => ({ p, lo, hi, n })
export const REKAP_KANTAH = {
  batch_id: 'KTH-001', seed: 1,
  per_jenis: [
    { jenis: 'overlap_gap', jenis_label: 'Overlap/Gap', sampel: 40, dinilai: 9, terkonfirmasi: 5, bukan: 2, ragu_dokumen: 1, ragu_lapangan: 1, kappa: 0.5, n_ganda: 4, kontrol_n: 3, kontrol_anomali: 1, tingkat_konfirmasi: W(0.714286, 0.358929, 0.917783, 7), fn_kontrol: W(0.333333, 0.06149, 0.792345, 3) },
    { jenis: 'shift', jenis_label: 'Bidang Tidak Tepat/Shift', sampel: 40, dinilai: 0, terkonfirmasi: 0, bukan: 0, ragu_dokumen: 0, ragu_lapangan: 0, kappa: null, n_ganda: 0, kontrol_n: 0, kontrol_anomali: 0, tingkat_konfirmasi: null, fn_kontrol: null },
  ],
  per_penilai: [{ penilai: 'pn1', dinilai: 5, terkonfirmasi: 3, bukan: 1, ragu: 1, ditandai_cepat: 1, rata_durasi_detik: 49 }, { penilai: 'pn2', dinilai: 11, terkonfirmasi: 4, bukan: 4, ragu: 3, ditandai_cepat: 0, rata_durasi_detik: 58 }],
  ditandai_cepat: [{ id: 'K-3', nib: '03.00227', jenis: 'overlap_gap', jenis_label: 'Overlap/Gap', penilai: 'pn2', durasi_detik: 3 }],
  ringkasan: { klaim_dinilai: 9, kontrol_dinilai: 3, kontrol_anomali: 1, fn_kontrol: W(0.333333, 0.06149, 0.792345, 3), pasangan_ganda: 4 },
}
export const REKAP_LAPANGAN = {
  batch_id: 'LAP-001', seed: 7, total_titik: 80, selesai: 12,
  per_jenis: [
    { jenis: 'shift', jenis_label: 'Bidang Tidak Tepat/Shift', selesai: 5, terkonfirmasi: 4, bukan: 1, tidak_pasti: 0, tingkat_konfirmasi: W(0.8, 0.375528, 0.963777, 5) },
    { jenis: 'luar_adm', jenis_label: 'Di Luar ADM', selesai: 4, terkonfirmasi: 2, bukan: 1, tidak_pasti: 1, tingkat_konfirmasi: W(0.666667, 0.207655, 0.93851, 3) },
  ],
  kontrol: { n: 3, bukan: 2, anomali: 1, tidak_pasti: 0, fn_kontrol: W(0.333333, 0.06149, 0.792345, 3) },
  pergeseran: { dx: [3, -6, 0, 2], dy: [4, 8, -5, -11], n: 4, rmse_x: 3.5, rmse_y: 7.516648, rmse_r: 8.291562, ce95: 14.351035, median_besar: 7.5,
    arah: [['utara', 0], ['timur laut', 1], ['timur', 0], ['tenggara', 0], ['selatan', 2], ['barat daya', 0], ['barat', 0], ['barat laut', 1]].map(([arah, jumlah]) => ({ arah, jumlah })) },
  letak_adm: { desa_lain: 1, melintasi: 1, di_dalam: 1, tidak_pasti: 1 },
  per_surveyor: [{ surveyor: 'sv1', selesai: 6, terkonfirmasi: 4, bukan: 1, tidak_pasti: 1, ditandai_cepat: 2, rata_durasi_detik: 40 }],
  ditandai_cepat: [{ id: 'T-00001', nib: '01.00001', jenis: 'shift', jenis_label: 'Bidang Tidak Tepat/Shift', surveyor: 'sv1', durasi_detik: 2 }],
  cek_silang_kantah: null,
}

export function pasangHasil({ ekspor404 = false } = {}) {
  const log = []
  http.defaults.adapter = async (cfg) => {
    const u = new URL('http://x' + cfg.url); const p = u.pathname
    log.push({ p, q: Object.fromEntries(u.searchParams), params: cfg.params, tipe: cfg.responseType })
    const ok = (data, headers = {}) => ({ data, status: 200, statusText: 'OK', headers, config: cfg })
    if (p === '/penilaian/rekap') return ok(REKAP_KANTAH)
    if (p === '/lapangan/rekap') return ok(REKAP_LAPANGAN)
    if (p === '/ekspor') {
      if (ekspor404) { const e = new Error('x'); e.response = { status: 404, data: new Blob([JSON.stringify({ message: 'Belum ada batch penilaian Kantah untuk diekspor.' })], { type: 'application/json' }) }; e.config = cfg; throw e }
      const m = cfg.params.metode === 'kantah' ? 'penilaian_kantah_KTH-001' : 'survei_lapangan_LAP-001'
      return ok(new Blob(['a,b\n1,2'], { type: cfg.params.format === 'csv' ? 'text/csv' : 'application/geopackage+sqlite3' }), { 'content-disposition': `attachment; filename="${m}.${cfg.params.format}"` })
    }
    const e = new Error('x'); e.response = { status: 404, data: { message: `stub: ${p}` } }; e.config = cfg; throw e
  }
  return { log }
}

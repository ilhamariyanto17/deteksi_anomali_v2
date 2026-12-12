// Mock Survei Lapangan (MOCK=true): bentuk respons IDENTIK dengan SurveiLapanganController (backend tahap 6),
// termasuk aturan validasi dan hitung pergeseran, supaya form yang sama jalan di mode demo dan API asli.
import mockData from './mock/data.json';

const tersimpan = new Map();   // id -> hasil tersimpan sesi ini
const sedang = new Set();
const MAKS_JARAK = 2000;

// Pendekatan TM-3 zona 48.2 (cukup untuk demo; server memakai rumus Snyder penuh).
export function pusatMock(lat, lon) {
  return { x: +(200000 + (lon - 106.5) * 111320 * Math.cos((lat * Math.PI) / 180) * 0.9999).toFixed(2), y: +(10000000 + lat * 110574 * 0.9999).toFixed(2) };
}
const statusDari = (s) => (!s ? 'belum' : s === 'tidak_pasti' ? 'ragu' : 'selesai');
const bawaan = (t) => (t.status ? { status: t.status, titik_batas: [], akurasi: 'fix', pdop: null, batas_fisik: null, pergeseran: t.pergeseran ? { dx: t.pergeseran.dx, dy: t.pergeseran.dy, besar: +Math.hypot(t.pergeseran.dx, t.pergeseran.dy).toFixed(2) } : null, letak_adm: t.letak_adm, desa_lapangan: null, dikonfirmasi_aparat: null, catatan: null, durasi_detik: t.durasi_detik, disimpan_pada: null } : null);
const hasilDari = (t) => tersimpan.get(t.id) || bawaan(t);
const statusAntrian = (t) => { const h = hasilDari(t); return h ? statusDari(h.status) : sedang.has(t.id) ? 'sedang' : 'belum'; };
const baris = (t) => ({ id: t.id, nib: t.nib, jenis: t.jenis, jenis_label: t.jenis_label, kantah: t.kantah, desa: t.desa, lat: t.lat, lon: t.lon, surveyor: t.surveyor, status_antrian: statusAntrian(t), durasi_detik: hasilDari(t)?.durasi_detik ?? null });
const gagal = (status, message) => Object.assign(new Error(message), { status });

export function mockLapangan(method, u, body) {
  const p = u.pathname, q = Object.fromEntries(u.searchParams); let m;
  const T = mockData.titik;
  if (p === '/api/lapangan/antrian' || (p === '/api/lapangan/titik' && method === 'GET')) {
    const items = T.map(baris).filter((t) => (!q.jenis || t.jenis === q.jenis) && (!q.status || t.status_antrian === q.status) && (!q.surveyor || t.surveyor === q.surveyor));
    return { items, total: items.length };
  }
  if (p === '/api/lapangan/antrian/progres') {
    const b = T.map(baris), sel = (a) => a.filter((t) => ['selesai', 'ragu'].includes(t.status_antrian)).length;
    const per = (kunci, daftar) => daftar.map((v) => { const a = b.filter((t) => t[kunci] === v); return { total: a.length, selesai: sel(a) }; });
    return { per_jenis: ['shift', 'luar_adm'].map((j, i) => ({ jenis: j, jenis_label: b.find((t) => t.jenis === j)?.jenis_label, ...per('jenis', [j])[0] })),
      per_surveyor: [...new Set(b.map((t) => t.surveyor))].sort().map((s) => ({ surveyor: s, ...per('surveyor', [s])[0] })) };
  }
  if (p === '/api/lapangan/rekap') return mockData.rekap_lapangan;
  if (!(m = p.match(/^\/api\/lapangan\/titik\/([^/]+)(?:\/(mulai|batal))?$/))) throw gagal(404, `mock: ${method} ${p}`);
  const [, id, aksi] = m; const t = T.find((x) => x.id === id);
  if (!t) throw gagal(404, 'Titik tidak ditemukan.');
  if (method === 'GET') {
    return { id: t.id, nib: t.nib, jenis: t.jenis, jenis_label: t.jenis_label, desa: t.desa, kecamatan: null, kantah: t.kantah, surveyor: t.surveyor, lat: t.lat, lon: t.lon, geometry: null,
      pusat_peta: pusatMock(t.lat, t.lon), zona: 'TM-3 zona 48.2', maks_jarak_pusat_m: MAKS_JARAK, status_antrian: statusAntrian(t), hasil: hasilDari(t) };
  }
  if (aksi === 'mulai') { if (statusAntrian(t) === 'belum') sedang.add(id); return { ok: true, status: statusAntrian(t) }; }
  if (aksi === 'batal') { sedang.delete(id); return { ok: true, status: statusAntrian(t) }; }
  // simpan
  if (hasilDari(t)) throw gagal(409, 'Titik ini sudah dikonfirmasi dan tidak dapat diubah.');
  if (body.jenis && body.jenis !== t.jenis) throw gagal(422, 'Jenis pada permintaan tidak sama dengan jenis titik ini.');
  const pts = body.titik_batas || [];
  if (t.jenis === 'shift' && body.status === 'terkonfirmasi' && pts.length < 1) throw gagal(422, 'Shift terkonfirmasi wajib memuat minimal 1 titik batas GNSS.');
  if (t.jenis === 'luar_adm' && body.status !== 'tidak_pasti' && !body.letak_adm) throw gagal(422, 'Di Luar ADM: isi letak bidang terhadap batas administrasi.');
  let pergeseran = null;
  if (t.jenis === 'shift' && pts.length >= 1) {
    const c = pusatMock(t.lat, t.lon), dx = pts.reduce((s, x) => s + x.x, 0) / pts.length - c.x, dy = pts.reduce((s, x) => s + x.y, 0) / pts.length - c.y;
    if (Math.hypot(dx, dy) > MAKS_JARAK) throw gagal(422, `Koordinat titik batas berjarak ${Math.hypot(dx, dy).toFixed(0)} m dari pusat bidang di peta (batas ${MAKS_JARAK} m). Periksa sistem koordinat: TM-3 zona 48.2, urutan X (Timur) lalu Y (Utara).`);
    pergeseran = { dx: +dx.toFixed(2), dy: +dy.toFixed(2), besar: +Math.hypot(dx, dy).toFixed(2) };
  }
  tersimpan.set(id, { status: body.status, titik_batas: pts, akurasi: body.akurasi ?? null, pdop: body.pdop ?? null, batas_fisik: body.batas_fisik ?? null, pergeseran, letak_adm: body.letak_adm ?? null,
    desa_lapangan: body.desa_lapangan ?? null, dikonfirmasi_aparat: body.dikonfirmasi_aparat ?? null, catatan: body.catatan ?? null, durasi_detik: body.durasi_detik ?? null, disimpan_pada: new Date().toISOString() });
  sedang.delete(id);
  return { ok: true, penilaian_id: tersimpan.size, status_antrian: statusDari(body.status), pergeseran };
}
export const _mockLapanganState = { tersimpan, sedang };

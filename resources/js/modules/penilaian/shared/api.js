// Adapter tunggal untuk semua akses data modul Penilaian Ahli Kantah & Survei Lapangan (API asli saja, tanpa data contoh).
// Tahap 4: request asli lewat instance axios `http` milik dashboard (api/client.js) sehingga
// baseURL '/api', token Bearer (Sanctum), dan timeout memakai satu sumber yang sama.
// Path di adapter ini ditulis '/api/...' (kontrak paket); awalan '/api' dibuang saat dikirim.
import { http } from '../../../api/client.js';
import { defaultConfig } from './config.js';

let C = { ...defaultConfig };
// Token tidak dikelola di sini lagi: interceptor axios di client.js membaca bpn_auth_token tiap request.
// setToken dipertahankan sebagai no-op agar API publik paket (index.js) tidak berubah.
export const setToken = () => {};
export function configurePenilaian(opts = {}) { C = { ...C, ...opts, ORTOFOTO: { ...C.ORTOFOTO, ...(opts.ORTOFOTO || {}) } }; }
export const getConfig = () => C;

// Pengaman: confidence model tidak pernah diteruskan ke UI penilai.
// Juga penanda bidang kontrol & penilaian ganda: tidak boleh sampai ke UI antrian/penilai (desain buta).
const STRIP = new Set(['confidence', 'skor_model', 'model_score', 'probabilitas', '_kontrol', 'is_kontrol', 'is_ganda']);
const clean = (o) => Array.isArray(o) ? o.map(clean) : o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).filter(([k]) => !STRIP.has(k)).map(([k, v]) => [k, clean(v)])) : o;

const keApi = (path) => path.replace(/^\/api(?=\/)/, '');

// Pesan galat dari backend (PenilaianGagal -> {message}) diteruskan ke UI; status disimpan di err.status.
// Galat dari permintaan berformat blob (ekspor): badan JSON {message} datang sebagai Blob; baca dulu agar
// pesan backend (mis. 404 "Belum ada batch…") sampai ke UI, bukan sekadar "GET /api/ekspor -> 404".
async function galatBlob(err, method, path) {
  const d = err?.response?.data;
  if (typeof Blob !== 'undefined' && d instanceof Blob) {
    try { return galat({ response: { status: err.response.status, data: JSON.parse(await d.text()) } }, method, path); } catch { /* bukan JSON */ }
  }
  return galat(err, method, path);
}
// Nama berkas dari header Content-Disposition (mis. penilaian_kantah_KTH-001.csv), bila ada.
const namaBerkas = (h) => /filename="?([^";]+)"?/i.exec(h?.['content-disposition'] || '')?.[1] || null;

function galat(err, method, path) {
  const tanpaRespons = err?.code === 'ECONNABORTED' ? 'waktu habis (server terlalu lama menjawab)' : 'tanpa respons (server tidak terjangkau atau proses terhenti)';
  const e = new Error(err?.response?.data?.message || `${method} ${path} -> ${err?.response?.status ?? tanpaRespons}`);
  e.status = err?.response?.status;
  return e;
}

// Sampling menjalankan query populasi yang berat (jutaan baris shp_features); timeout default axios (6 dtk) membuat
// request terputus dan UI hanya menampilkan "tanpa respons". Beri waktu lebih longgar khusus endpoint itu.
const TIMEOUT_SAMPLING = 5 * 60 * 1000;
// Antrian/rekap menghitung usulan tingkat (irisan geometri PostGIS) saat cache dingin; timeout default 6 dtk terlalu pendek.
const TIMEOUT_ANTRIAN = 2 * 60 * 1000;
async function req(method, path, body, opsi = {}) {
  try {
    const { data } = await http.request({ method, url: keApi(path), data: body, ...opsi });
    return clean(data);
  } catch (err) {
    throw galat(err, method, path);
  }
}

const qs = (o) => new URLSearchParams(Object.entries(o).filter(([, v]) => v !== '' && v != null)).toString();
export const api = {
  // filter: { jenis, tingkat (berat|sedang|ringan|tidak_diklasifikasi|tidak_terhitung|tertahan), desa, status: belum|sedang|selesai|ragu, keputusan, penilai }
  // Respons: { items[] (memuat field tingkat usulan), total, opsi: { desa[] } }
  antrian: (f = {}, kantah = C.KANTAH) => req('GET', `/api/penilaian/antrian?${qs({ kantah, ...(typeof f === 'string' ? { jenis: f } : f) })}`, undefined, { timeout: TIMEOUT_ANTRIAN }),
  // Klaim berikutnya menurut query yang sama dengan antrian (+ kecuali = id klaim yang baru selesai). { id, item } (id null bila habis).
  berikutnya: (f = {}, kantah = C.KANTAH) => req('GET', `/api/penilaian/antrian/berikutnya?${qs({ kantah, ...(typeof f === 'string' ? { jenis: f } : f) })}`, undefined, { timeout: TIMEOUT_ANTRIAN }),
  progresAntrian: (kantah = C.KANTAH) => req('GET', `/api/penilaian/antrian/progres?${qs({ kantah })}`, undefined, { timeout: TIMEOUT_ANTRIAN }),
  mulaiKlaim: (id) => req('POST', `/api/penilaian/klaim/${id}/mulai`, {}),
  batalKlaim: (id) => req('POST', `/api/penilaian/klaim/${id}/batal`, {}),
  antrianLapangan: (f = {}) => req('GET', `/api/lapangan/antrian?${qs(f)}`),
  progresLapangan: () => req('GET', '/api/lapangan/antrian/progres'),
  getTitik: (id) => req('GET', `/api/lapangan/titik/${id}`),
  mulaiTitik: (id) => req('POST', `/api/lapangan/titik/${id}/mulai`, {}),
  batalTitik: (id) => req('POST', `/api/lapangan/titik/${id}/batal`, {}),
  klaim: (id) => req('GET', `/api/penilaian/klaim/${id}`),
  nilai: (id, data) => req('POST', `/api/penilaian/klaim/${id}/nilai`, data),
  // Rekap batch; saringan query aktif (jenis, tingkat, desa, status, keputusan, penilai) memengaruhi `kpi` dan `pecahan`.
  rekap: (f = {}) => req('GET', `/api/penilaian/rekap?${qs(f)}`, undefined, { timeout: TIMEOUT_ANTRIAN }),
  getSampling: (metode = 'kantah') => req('GET', `/api/sampling?metode=${metode}`, undefined, { timeout: TIMEOUT_SAMPLING }),
  postSampling: (metode, d) => req('POST', `/api/sampling?metode=${metode}`, d, { timeout: TIMEOUT_SAMPLING }),
  // Hitung alokasi tanpa menyimpan apa pun (backend: ?simulasi=1).
  simulasiSampling: (metode, d) => req('POST', `/api/sampling?metode=${metode}&simulasi=1`, d, { timeout: TIMEOUT_SAMPLING }),
  // Bidang tetangga & temuan tambahan (A.5)
  bidang: (nib, klaim) => req('GET', `/api/bidang/${encodeURIComponent(nib)}?${qs({ klaim })}`),
  temuanTambahan: (f = {}) => req('GET', `/api/penilaian/temuan-tambahan?${qs(f)}`),
  simpanTemuan: (d) => req('POST', '/api/penilaian/temuan-tambahan', d),
  usulkanTemuan: (id) => req('POST', `/api/penilaian/temuan-tambahan/${encodeURIComponent(id)}/usulkan-lapangan`, {}),
  putuskanUsulan: (id, keputusan, catatan) => req('POST', `/api/penilaian/temuan-tambahan/${encodeURIComponent(id)}/keputusan-usulan`, { keputusan, ...(catatan ? { catatan } : {}) }),
  // Layer Batas Administrasi (A.6): GeoJSON garis + label desa/kelurahan; bbox = minLon,minLat,maxLon,maxLat.
  batasAdministrasi: (f = {}) => req('GET', `/api/batas-administrasi?${qs(f)}`),
  // Layer ortofoto per desa dari GeoServer: { base_url, wms_url, workspace, format, layers: [{ kunci, nama, layer }] }.
  ortofoto: () => req('GET', '/api/ortofoto'),
  // Seed/Job tersimpan (A.7): hanya validator & admin.
  daftarSeed: (metode) => req('GET', `/api/sampel/seed?metode=${metode}`, undefined, { timeout: TIMEOUT_ANTRIAN }),
  detailSeed: (id) => req('GET', `/api/sampel/seed/${encodeURIComponent(id)}`, undefined, { timeout: TIMEOUT_ANTRIAN }),
  // Isi seed berhalaman (menu "Lihat data"): f = { halaman, per, jenis, desa, q }.
  dataSeed: (id, f = {}) => req('GET', `/api/sampel/seed/${encodeURIComponent(id)}/data?${qs(f)}`, undefined, { timeout: TIMEOUT_ANTRIAN }),
  muatSeed: (id, konfirmasi = false) => req('POST', `/api/sampel/seed/${encodeURIComponent(id)}/muat`, { konfirmasi }),
  hapusSeed: (id) => req('DELETE', `/api/sampel/seed/${encodeURIComponent(id)}`),
  duplikasiSeed: (id, nama) => req('POST', `/api/sampel/seed/${encodeURIComponent(id)}/duplikasi`, nama ? { nama } : {}),
  rekapLapangan: () => req('GET', '/api/lapangan/rekap'),
  titik: () => req('GET', '/api/lapangan/titik'),
  simpanTitik: (id, d) => req('POST', `/api/lapangan/titik/${id}`, d),
  async ekspor(format = 'csv', metode = 'kantah') {
    try {
      const { data, headers } = await http.get('/ekspor', { params: { metode, format }, responseType: 'blob', timeout: 2 * 60 * 1000 });
      data.namaBerkas = namaBerkas(headers); // UI memakai nama dari server (memuat id batch) bila ada
      return data;
    } catch (err) { throw await galatBlob(err, 'GET', '/api/ekspor'); }
  },
};
export function downloadBlob(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); }
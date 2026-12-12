// Data demo lokal — bentuk & nilainya meniru persis respons API Laravel
// (lihat backend/database/seeders/BpnDemoSeeder.php) sehingga frontend
// tetap bisa didemokan walau backend belum dijalankan.

export const KECAMATAN = [
  { id: 1, nama: 'Ngaglik', total_bidang: 205000, total_anomali: 18932, skor_prioritas: 98.7, trend: 'up', progres_persen: 92.1, center_lat: -7.6802, center_lng: 110.3919 },
  { id: 2, nama: 'Depok', total_bidang: 172000, total_anomali: 15732, skor_prioritas: 92.4, trend: 'up', progres_persen: 89.3, center_lat: -7.7702, center_lng: 110.4067 },
  { id: 3, nama: 'Godean', total_bidang: 156000, total_anomali: 14281, skor_prioritas: 88.1, trend: 'up', progres_persen: 67.6, center_lat: -7.7788, center_lng: 110.2892 },
  { id: 4, nama: 'Mlati', total_bidang: 145000, total_anomali: 13214, skor_prioritas: 82.3, trend: 'up', progres_persen: 90.2, center_lat: -7.7484, center_lng: 110.3378 },
  { id: 5, nama: 'Kalasan', total_bidang: 132000, total_anomali: 12104, skor_prioritas: 78.6, trend: 'up', progres_persen: 91.7, center_lat: -7.7639, center_lng: 110.4586 },
  { id: 6, nama: 'Sleman', total_bidang: 121000, total_anomali: 11008, skor_prioritas: 74.2, trend: 'flat', progres_persen: 85.4, center_lat: -7.7018, center_lng: 110.3572 },
  { id: 7, nama: 'Minggir', total_bidang: 94000, total_anomali: 8563, skor_prioritas: 65.8, trend: 'down', progres_persen: 71.9, center_lat: -7.7515, center_lng: 110.2417 },
  { id: 8, nama: 'Seyegan', total_bidang: 87000, total_anomali: 7965, skor_prioritas: 61.2, trend: 'flat', progres_persen: 74.5, center_lat: -7.7395, center_lng: 110.2978 },
  { id: 9, nama: 'Tempel', total_bidang: 68000, total_anomali: 6232, skor_prioritas: 54.0, trend: 'down', progres_persen: 80.3, center_lat: -7.6489, center_lng: 110.2839 },
  { id: 10, nama: 'Berbah', total_bidang: 57000, total_anomali: 5177, skor_prioritas: 48.5, trend: 'down', progres_persen: 83.6, center_lat: -7.7877, center_lng: 110.4436 },
  { id: 11, nama: 'Gamping', total_bidang: 54000, total_anomali: 4890, skor_prioritas: 46.1, trend: 'flat', progres_persen: 78.8, center_lat: -7.7906, center_lng: 110.3287 },
]

export const JENIS_ANOMALI = [
  { id: 1, nama: 'Overlap - Gap', kode: 'OVL_GAP', warna: '#E53935', bobot: 5, jumlah: 31234, persentase: 24.97, deskripsi: 'Terdapat tumpang tindih antar bidang atau terdapat celah (gap) di antara bidang.', aktif: true },
  { id: 2, nama: 'Tidak pada Posisi Sebenarnya', kode: 'POS_SHIFT', warna: '#FB8C00', bobot: 4, jumlah: 22325, persentase: 17.82, deskripsi: 'Geometri bidang bergeser dari posisi sebenarnya di lapangan berdasarkan citra terkini.', aktif: true },
  { id: 3, nama: 'Area Non-Bidang (Tutupan Lahan)', kode: 'NON_BIDANG', warna: '#FDD835', bobot: 3, jumlah: 17642, persentase: 14.09, deskripsi: 'Bidang terindikasi berada pada area yang bukan merupakan objek bidang tanah.', aktif: true },
  { id: 4, nama: 'Perbedaan Luas SU & Geometri', kode: 'LUAS_DIFF', warna: '#8E24AA', bobot: 4, jumlah: 15236, persentase: 12.17, deskripsi: 'Luas pada Surat Ukur berbeda signifikan dengan luas hasil pengukuran geometri terkini.', aktif: true },
  { id: 5, nama: 'Anomali Luas', kode: 'LUAS_ANOM', warna: '#FB8C00', bobot: 3, jumlah: 12986, persentase: 10.37, deskripsi: 'Luas bidang berada di luar rentang wajar dibanding bidang sekitarnya.', aktif: true },
  { id: 6, nama: 'Bidang Seragam', kode: 'SERAGAM', warna: '#43A047', bobot: 2, jumlah: 11045, persentase: 8.83, deskripsi: 'Pola bentuk dan ukuran bidang yang seragam mengindikasikan kemungkinan hasil digitasi otomatis yang keliru.', aktif: true },
  { id: 7, nama: 'Duplikasi Geometri', kode: 'DUP_GEOM', warna: '#00ACC1', bobot: 3, jumlah: 6742, persentase: 5.37, deskripsi: 'Ditemukan lebih dari satu geometri untuk bidang yang sama pada basis data.', aktif: true },
]

export const TREND_ANOMALI = [
  { bulan: 'Jan', jumlah: 167542 },
  { bulan: 'Feb', jumlah: 152308 },
  { bulan: 'Mar', jumlah: 145237 },
  { bulan: 'Apr', jumlah: 136221 },
  { bulan: 'Mei', jumlah: 128443 },
  { bulan: 'Jun', jumlah: 125210 },
]

export const PETUGAS = [
  { id: 1, nama: 'Operator 1', jabatan: 'Operator Validasi', tugas: 2340, selesai: 2120, dalam_proses: 110, belum_dikerjakan: 110, produktivitas: 90.6 },
  { id: 2, nama: 'Operator 2', jabatan: 'Operator Validasi', tugas: 2150, selesai: 1956, dalam_proses: 97, belum_dikerjakan: 97, produktivitas: 91.0 },
  { id: 3, nama: 'Operator 3', jabatan: 'Operator Validasi', tugas: 1980, selesai: 1745, dalam_proses: 120, belum_dikerjakan: 115, produktivitas: 88.1 },
  { id: 4, nama: 'Operator 4', jabatan: 'Operator Validasi', tugas: 1890, selesai: 1610, dalam_proses: 105, belum_dikerjakan: 175, produktivitas: 85.2 },
]

const DESA_MAP = {
  Ngaglik: ['Sardonoharjo', 'Sinduharjo', 'Minomartani', 'Sukoharjo'],
  Depok: ['Caturtunggal', 'Maguwoharjo', 'Condongcatur'],
  Godean: ['Sidoagung', 'Sidoarum', 'Sidokarto'],
  Mlati: ['Sinduadi', 'Tirtoadi', 'Sendangadi'],
  Kalasan: ['Tamanmartani', 'Purwomartani', 'Selomartani'],
  Sleman: ['Triharjo', 'Caturharjo', 'Tridadi'],
  Minggir: ['Sendangmulyo', 'Sendangrejo'],
  Seyegan: ['Margoagung', 'Margodadi'],
  Tempel: ['Margorejo', 'Banyurejo'],
  Berbah: ['Tegaltirto', 'Sendangtirto'],
  Gamping: ['Trihanggo', 'Ambarketawang', 'Balecatur'],
}

const NAMA_DEPAN = ['Budi', 'Siti', 'Agus', 'Dewi', 'Sri', 'Eko', 'Rini', 'Hendra', 'Wati', 'Joko', 'Yuni', 'Bambang', 'Ani', 'Wahyu', 'Lestari']
const NAMA_BELAKANG = ['Santoso', 'Rahmawati', 'Wijaya', 'Kusuma', 'Nugroho', 'Setiawan', 'Handayani', 'Purnomo', 'Utami', 'Saputra']

function seededRandom(seed) {
  let s = seed
  return () => {
    s = (s * 9301 + 49297) % 233280
    return s / 233280
  }
}

function buildPolygon(lat, lng, size, rnd) {
  const j = () => (rnd() - 0.5) * size * 0.5
  const pts = [
    [lng - size + j(), lat - size + j()],
    [lng + size + j(), lat - size + j()],
    [lng + size + j(), lat + size + j()],
    [lng - size + j(), lat + size + j()],
  ]
  pts.push(pts[0])
  return { type: 'Polygon', coordinates: [pts] }
}

// Bidang contoh persis seperti panel "Detail Bidang Terpilih" pada referensi
const BIDANG_KHUSUS = {
  id: 1,
  nib: '32.15.0201.00456.00123',
  desa_kelurahan: 'Trihanggo',
  kecamatan: 'Gamping',
  kecamatan_id: 11,
  luas_su: 245,
  luas_geometri: 271,
  selisih_luas: 26,
  selisih_persen: 10.61,
  jenis_hak: 'Hak Milik',
  no_hak: '02345',
  pemilik: 'Budi Santoso',
  status_anomali: 'anomali',
  tingkat_keparahan: 'tinggi',
  status_pemeriksaan: 'sudah_diperiksa',
  status_progres: 'corrected',
  center_lat: -7.744512,
  center_lng: 110.37219,
  jumlah_vertex: 8,
  diperiksa_oleh: 'Siti Rahmawati',
  tgl_update: '2024-05-12',
  geometry: buildPolygon(-7.744512, 110.37219, 0.00045, seededRandom(7)),
  geometry_su: buildPolygon(-7.744512, 110.37219, 0.0004, seededRandom(11)),
  anomalis: [
    { jenis_anomali: 'Overlap - Gap', tingkat_keparahan: 'tinggi', status: 'corrected' },
    { jenis_anomali: 'Tidak pada Posisi Sebenarnya', tingkat_keparahan: 'tinggi', status: 'corrected' },
    { jenis_anomali: 'Perbedaan Luas SU & Geometri', tingkat_keparahan: 'tinggi', status: 'corrected' },
  ],
  detected_problems: ['Overlap - Gap', 'Tidak pada Posisi Sebenarnya', 'Perbedaan Luas SU & Geometri'],
}

function generateBidang() {
  const rnd = seededRandom(42)
  const list = [BIDANG_KHUSUS]
  let counter = 2

  KECAMATAN.forEach((kec) => {
    const desaList = DESA_MAP[kec.nama] || [kec.nama]
    const jumlahSampel = 22

    for (let i = 0; i < jumlahSampel; i++) {
      const isAnomali = rnd() < 0.3
      const lat = kec.center_lat + (rnd() - 0.5) * 0.03
      const lng = kec.center_lng + (rnd() - 0.5) * 0.03
      const luasSu = Math.round(80 + rnd() * 820)
      const selisihPersen = isAnomali ? +(3 + rnd() * 19).toFixed(2) : +(rnd() * 1.5).toFixed(2)
      const sign = rnd() > 0.5 ? 1 : -1
      const luasGeometri = +(luasSu * (1 + (selisihPersen / 100) * sign)).toFixed(2)
      const tingkat = isAnomali ? ['tinggi', 'tinggi', 'sedang', 'sedang', 'rendah'][Math.floor(rnd() * 5)] : 'tidak_ada'
      const sudahDiperiksa = rnd() < 0.95
      const jenis = JENIS_ANOMALI[Math.floor(rnd() * JENIS_ANOMALI.length)]

      list.push({
        id: counter,
        nib: `32.15.${String(kec.id).padStart(4, '0')}.${String(Math.floor(rnd() * 90000) + 1000).padStart(5, '0')}.${String(Math.floor(rnd() * 900) + 1).padStart(5, '0')}`,
        desa_kelurahan: desaList[Math.floor(rnd() * desaList.length)],
        kecamatan: kec.nama,
        kecamatan_id: kec.id,
        luas_su: luasSu,
        luas_geometri: luasGeometri,
        selisih_luas: +(luasGeometri - luasSu).toFixed(2),
        selisih_persen: selisihPersen,
        jenis_hak: ['Hak Milik', 'Hak Guna Bangunan', 'Hak Pakai'][Math.floor(rnd() * 3)],
        no_hak: String(Math.floor(rnd() * 90000) + 1000),
        pemilik: `${NAMA_DEPAN[Math.floor(rnd() * NAMA_DEPAN.length)]} ${NAMA_BELAKANG[Math.floor(rnd() * NAMA_BELAKANG.length)]}`,
        status_anomali: isAnomali ? 'anomali' : 'sehat',
        tingkat_keparahan: tingkat,
        status_pemeriksaan: sudahDiperiksa ? 'sudah_diperiksa' : 'belum_diperiksa',
        status_progres: isAnomali ? ['detected', 'verified', 'assigned', 'corrected', 'approved'][Math.floor(rnd() * 5)] : null,
        center_lat: lat,
        center_lng: lng,
        jumlah_vertex: 4 + Math.floor(rnd() * 6),
        diperiksa_oleh: sudahDiperiksa ? ['Siti Rahmawati', 'Operator 1', 'Operator 2', 'Operator 3'][Math.floor(rnd() * 4)] : null,
        tgl_update: '2024-0' + (1 + Math.floor(rnd() * 6)) + '-' + String(1 + Math.floor(rnd() * 27)).padStart(2, '0'),
        geometry: buildPolygon(lat, lng, 0.0002 + rnd() * 0.0004, rnd),
        geometry_su: buildPolygon(lat, lng, 0.00018 + rnd() * 0.00035, rnd),
        jenis_anomali: isAnomali ? jenis.nama : null,
        jenis_anomali_kode: isAnomali ? jenis.kode : null,
        luas_overlap: isAnomali ? Math.floor(5 + rnd() * 115) : null,
        catatan_deteksi_ai: isAnomali ? 'Terdeteksi otomatis oleh model AI berdasarkan citra ortho dan data geometri terkini.' : null,
        rekomendasi: isAnomali ? 'Lakukan penyesuaian batas bidang sesuai hasil survey/pengukuran ulang.' : null,
      })
      counter++
    }
  })

  return list
}

export const BIDANG_TANAH = generateBidang()

// ---------------------------------------------------------------------
// Fungsi-fungsi berikut mengembalikan bentuk data yang identik dengan
// respons endpoint Laravel terkait (lihat backend/routes/api.php).
// ---------------------------------------------------------------------

export function getBeranda() {
  return {
    summary: {
      total_bidang: 1256321,
      bidang_sehat: 1131111,
      bidang_sehat_pct: 90.04,
      bidang_anomali: 125210,
      bidang_anomali_pct: 9.96,
      kualitas_data_pct: 90.04,
      sudah_diperiksa: 1195105,
      sudah_diperiksa_pct: 95.13,
      belum_diperiksa: 61216,
      belum_diperiksa_pct: 4.87,
    },
    distribusi_anomali: JENIS_ANOMALI.map((j) => ({ nama: j.nama, kode: j.kode, warna: j.warna, jumlah: j.jumlah, persentase: j.persentase })),
    top_kecamatan: [...KECAMATAN].sort((a, b) => b.total_anomali - a.total_anomali).slice(0, 10).map((k) => ({ nama: k.nama, total_anomali: k.total_anomali })),
    trend_anomali: TREND_ANOMALI,
    ranking_prioritas: [...KECAMATAN].sort((a, b) => b.skor_prioritas - a.skor_prioritas).slice(0, 5).map((k) => ({ nama: k.nama, total_anomali: k.total_anomali, skor_prioritas: k.skor_prioritas, trend: k.trend })),
    alur_pemeriksaan: [
      { status: 'Detected', label: 'Terdeteksi', jumlah: 125210, persen: 100.0 },
      { status: 'Verified', label: 'Terverifikasi', jumlah: 98423, persen: 78.7 },
      { status: 'Assigned', label: 'Ditugaskan', jumlah: 71235, persen: 56.9 },
      { status: 'Corrected', label: 'Diperbaiki', jumlah: 43864, persen: 35.1 },
      { status: 'Approved', label: 'Disetujui', jumlah: 28112, persen: 22.5 },
    ],
    progres_perbaikan_pct: 22.5,
    target_tahun_pct: 60,
    insight: [
      'Jenis anomali yang paling dominan adalah Overlap - Gap (24,97% dari total anomali).',
      'Kecamatan Ngaglik memiliki kombinasi jumlah anomali tinggi dan tingkat prioritas tertinggi (Skor 98,7).',
      'Fokus perbaikan disarankan pada anomali Perbedaan Luas SU & Geometri di wilayah utara.',
    ],
    indeks_prioritas: { kecamatan: 'Ngaglik', skor: 98.7 },
  }
}

export function getWilayah() {
  return {
    kabupaten: ['Kab. Sleman'],
    tahun_data: [2022, 2023, 2024],
    kecamatan: KECAMATAN.map((k) => ({ id: k.id, nama: k.nama, kabupaten: 'Kab. Sleman' })),
    desa: BIDANG_TANAH.map((b) => ({ desa_kelurahan: b.desa_kelurahan, kecamatan_id: b.kecamatan_id })),
  }
}

export function getPetaLayers() {
  return {
    layer_dasar: [
      { key: 'bidang_tanah', label: 'Bidang Tanah', default: true },
      { key: 'batas_administrasi', label: 'Batas Administrasi', default: true },
      { key: 'jalan', label: 'Jalan', default: true },
      { key: 'sungai', label: 'Sungai', default: true },
      { key: 'bangunan', label: 'Bangunan', default: false },
      { key: 'orthophoto', label: 'Orthophoto 2024', default: true },
      { key: 'tutupan_lahan', label: 'Tutupan Lahan', default: false },
      { key: 'kontur', label: 'Kontur', default: false },
    ],
    legend: [
      { key: 'tinggi', label: 'Prioritas Tinggi', warna: '#E53935' },
      { key: 'sedang', label: 'Prioritas Sedang', warna: '#FB8C00' },
      { key: 'tanpa_overlap', label: 'Tanpa Overlap', warna: '#43A047' },
      { key: 'belum_diperiksa', label: 'Belum Diperiksa', warna: '#9E9E9E' },
    ],
  }
}

export function getPetaBidang(params = {}) {
  let list = BIDANG_TANAH
  if (params.kecamatan_id) list = list.filter((b) => String(b.kecamatan_id) === String(params.kecamatan_id))
  if (params.status) list = list.filter((b) => b.status_anomali === params.status)
  if (params.jenis_anomali_id) {
    const jenis = JENIS_ANOMALI.find((j) => String(j.id) === String(params.jenis_anomali_id))
    if (jenis) list = list.filter((b) => b.jenis_anomali_kode === jenis.kode)
  }
  if (params.tingkat && params.tingkat.length > 0) {
    const tingkatArr = Array.isArray(params.tingkat) ? params.tingkat : [params.tingkat]
    list = list.filter((b) => tingkatArr.includes(b.tingkat_keparahan))
  }
  if (params.search) list = list.filter((b) => b.nib.includes(params.search) || b.pemilik.toLowerCase().includes(params.search.toLowerCase()))

  return {
    type: 'FeatureCollection',
    features: list.slice(0, params.limit || 300).map((b) => ({
      type: 'Feature',
      geometry: b.geometry,
      properties: { ...b },
    })),
  }
}

export function getPetaBidangDetail(nib) {
  return BIDANG_TANAH.find((b) => b.nib === nib) || BIDANG_KHUSUS
}

export function getAnomaliList(params = {}) {
  let list = BIDANG_TANAH.filter((b) => b.status_anomali === 'anomali')
  if (params.jenis_anomali_id) {
    const jenis = JENIS_ANOMALI.find((j) => String(j.id) === String(params.jenis_anomali_id))
    if (jenis) list = list.filter((b) => b.jenis_anomali_kode === jenis.kode)
  }
  if (params.tingkat && params.tingkat.length > 0) {
    const tingkatArr = Array.isArray(params.tingkat) ? params.tingkat : [params.tingkat]
    list = list.filter((b) => tingkatArr.includes(b.tingkat_keparahan))
  }
  if (params.kecamatan_id) list = list.filter((b) => String(b.kecamatan_id) === String(params.kecamatan_id))
  if (params.search) list = list.filter((b) => b.nib.includes(params.search))

  const perPage = Number(params.per_page || 25)
  const page = Number(params.page || 1)
  const total = list.length
  const start = (page - 1) * perPage
  const pageItems = list.slice(start, start + perPage)

  return {
    data: pageItems.map((b, i) => ({
      id: b.id,
      nib: b.nib,
      jenis_anomali: b.jenis_anomali,
      jenis_anomali_kode: b.jenis_anomali_kode,
      tingkat_keparahan: b.tingkat_keparahan,
      luas_overlap: b.luas_overlap,
      luas_su: b.luas_su,
      luas_geometri: b.luas_geometri,
      kecamatan: b.kecamatan,
      desa_kelurahan: b.desa_kelurahan,
      status: b.status_progres,
      status_pemeriksaan: b.status_pemeriksaan,
    })),
    meta: { current_page: page, last_page: Math.max(1, Math.ceil(total / perPage)), per_page: perPage, total },
  }
}

export function getAnomaliStats(params = {}) {
  let list = BIDANG_TANAH.filter((b) => b.status_anomali === 'anomali')
  if (params.jenis_anomali_id) {
    const jenis = JENIS_ANOMALI.find((j) => String(j.id) === String(params.jenis_anomali_id))
    if (jenis) list = list.filter((b) => b.jenis_anomali_kode === jenis.kode)
  }
  return {
    total: list.length,
    tinggi: list.filter((b) => b.tingkat_keparahan === 'tinggi').length,
    sedang: list.filter((b) => b.tingkat_keparahan === 'sedang').length,
    rendah: list.filter((b) => b.tingkat_keparahan === 'rendah').length,
  }
}

export function getAnomaliDetail(nib) {
  const b = BIDANG_TANAH.find((x) => x.nib === nib) || BIDANG_KHUSUS
  return {
    nib: b.nib,
    jenis_anomali: b.jenis_anomali || 'Overlap - Gap',
    tingkat_keparahan: b.tingkat_keparahan,
    luas_overlap: b.luas_overlap,
    luas_su: b.luas_su,
    luas_geometri: b.luas_geometri,
    kecamatan: b.kecamatan,
    desa_kelurahan: b.desa_kelurahan,
    catatan_deteksi_ai: b.catatan_deteksi_ai || 'Terdeteksi otomatis oleh model AI berdasarkan citra ortho dan data geometri terkini.',
    rekomendasi: b.rekomendasi || 'Lakukan penyesuaian batas bidang sesuai hasil survey/pengukuran ulang.',
    bidang_tanggetangga: 2,
    geometry: b.geometry,
    geometry_su: b.geometry_su,
    center_lat: b.center_lat,
    center_lng: b.center_lng,
  }
}

export function getPemeriksaanQueue() {
  const items = BIDANG_TANAH.filter((b) => b.status_anomali === 'anomali' && b.status_pemeriksaan === 'belum_diperiksa')
  return { total: items.length, items: items.map((b) => ({ id: b.id, nib: b.nib })) }
}

export function getPemeriksaanDetail(nib) {
  const antrian = BIDANG_TANAH.filter((b) => b.status_anomali === 'anomali')
  const idx = antrian.findIndex((b) => b.nib === nib)
  const bidang = antrian[idx] || BIDANG_KHUSUS

  return {
    bidang: {
      ...bidang,
      kecamatan: { nama: bidang.kecamatan },
      anomalis: bidang.detected_problems
        ? bidang.anomalis
        : [{ jenis_anomali: { nama: bidang.jenis_anomali || 'Overlap - Gap' }, tingkat_keparahan: bidang.tingkat_keparahan }],
    },
    posisi_antrian: idx === -1 ? 1 : idx + 1,
    total_antrian: antrian.length,
    nib_berikutnya: antrian[idx + 1]?.nib || null,
  }
}

export function getPerbaikanDetail(nib) {
  const bidang = BIDANG_TANAH.find((b) => b.nib === nib) || BIDANG_KHUSUS
  const riwayat = nib === BIDANG_KHUSUS.nib
    ? [{ versi: 'v2', luas_awal: 271, luas_baru: 253, selisih: -18, selisih_persen: -6.64, jumlah_vertex: 8, dibuat_oleh: 'operator1', keterangan: 'Penyesuaian batas sesuai hasil validasi.', created_at: '2024-05-14' }]
    : []

  return {
    bidang: { ...bidang, kecamatan: { nama: bidang.kecamatan }, riwayat_perbaikan: riwayat },
    versi_saat_ini: `v${riwayat.length + 1}`,
  }
}

export function getMonitoring() {
  return {
    total_tugas: 125210,
    sudah_dikerjakan: { jumlah: 119195, persen: 95.13 },
    dalam_proses: { jumlah: 4285, persen: 3.42 },
    selesai: { jumlah: 115027, persen: 91.71 },
    belum_dikerjakan: { jumlah: 6015, persen: 4.87 },
    progres_per_status: [
      { status: 'Detected', jumlah: 125210, persen: 100.0 },
      { status: 'Verified', jumlah: 119195, persen: 95.2 },
      { status: 'Assigned', jumlah: 102234, persen: 81.6 },
      { status: 'Corrected', jumlah: 87683, persen: 70.0 },
      { status: 'Approved', jumlah: 75827, persen: 60.6 },
    ],
    progres_per_kecamatan: [
      { nama: 'Ngaglik', progres_persen: 92.1, sisa: 1489 },
      { nama: 'Depok', progres_persen: 89.3, sisa: 1700 },
      { nama: 'Godean', progres_persen: 67.6, sisa: 1782 },
      { nama: 'Mlati', progres_persen: 90.2, sisa: 1305 },
      { nama: 'Kalasan', progres_persen: 91.7, sisa: 1019 },
    ],
    kinerja_petugas: PETUGAS,
  }
}

export function getLaporanJenis() {
  return [
    { key: 'ringkasan', nama: 'Laporan Ringkasan', deskripsi: 'Rekapitulasi kondisi anomali secara umum' },
    { key: 'per_wilayah', nama: 'Laporan per Wilayah', deskripsi: 'Laporan anomali per kabupaten/kecamatan/desa' },
    { key: 'per_jenis', nama: 'Laporan per Jenis Anomali', deskripsi: 'Rekap per jenis anomali' },
    { key: 'petugas', nama: 'Laporan Petugas', deskripsi: 'Rekap kinerja petugas/operator' },
    { key: 'perbaikan', nama: 'Laporan Perbaikan', deskripsi: 'Rekap hasil perbaikan data' },
    { key: 'bulanan', nama: 'Laporan Bulanan', deskripsi: 'Perkembangan hasil bulan berjalan' },
  ]
}

export function getAnalitikHeatmap() {
  const points = BIDANG_TANAH.filter((b) => b.status_anomali === 'anomali').map((b) => [
    b.center_lat,
    b.center_lng,
    b.tingkat_keparahan === 'tinggi' ? 1.0 : b.tingkat_keparahan === 'sedang' ? 0.6 : 0.3,
  ])

  return {
    points,
    insight: [
      'Kepadatan anomali tertinggi di wilayah Sleman bagian utara.',
      'Sebagian besar anomali dipengaruhi oleh Overlap - Gap dan Perbedaan Luas SU & Geometri.',
      'Prediksi menunjukkan wilayah utara berpotensi memiliki anomali tinggi pada tahun berikutnya.',
    ],
  }
}

export function getPengaturanJenisAnomali() {
  return JENIS_ANOMALI
}

// ---------------------------------------------------------------------
// Data peta publik (landing page): provinsi & kantor BPN se-Indonesia.
// Mengikuti kontrak endpoint /api/publik/* pada backend Laravel.
// ---------------------------------------------------------------------

const PROVINSI_ROWS = [
  ['Aceh', 'AC', -5.548, 95.323, 9],
  ['Sumatera Utara', 'SU', 3.595, 98.672, 24],
  ['Sumatera Barat', 'SB', -0.947, 100.417, 10],
  ['Riau', 'RI', 0.533, 101.450, 15],
  ['Jambi', 'JA', -1.610, 103.610, 9],
  ['Sumatera Selatan', 'SS', -2.990, 104.756, 11],
  ['Bengkulu', 'BE', -3.795, 102.259, 6],
  ['Lampung', 'LA', -5.429, 105.261, 13],
  ['Kepulauan Bangka Belitung', 'BB', -2.132, 106.114, 5],
  ['Kepulauan Riau', 'KR', 0.919, 104.458, 6],
  ['DKI Jakarta', 'JK', -6.208, 106.845, 32],
  ['Jawa Barat', 'JB', -6.917, 107.619, 56],
  ['Jawa Tengah', 'JT', -6.966, 110.417, 48],
  ['DI Yogyakarta', 'YO', -7.797, 110.370, 12],
  ['Jawa Timur', 'JI', -7.250, 112.768, 52],
  ['Banten', 'BT', -6.120, 106.150, 17],
  ['Bali', 'BA', -8.409, 115.189, 14],
  ['Nusa Tenggara Barat', 'NB', -8.583, 116.116, 10],
  ['Nusa Tenggara Timur', 'NT', -10.178, 123.607, 8],
  ['Kalimantan Barat', 'KB', -0.026, 109.342, 18],
  ['Kalimantan Tengah', 'KT', -2.209, 113.916, 9],
  ['Kalimantan Selatan', 'KS', -3.319, 114.590, 11],
  ['Kalimantan Timur', 'KI', -0.502, 117.153, 14],
  ['Kalimantan Utara', 'KU', 2.837, 117.368, 5],
  ['Sulawesi Utara', 'SA', 1.474, 124.842, 9],
  ['Sulawesi Tengah', 'ST', -0.897, 119.878, 8],
  ['Sulawesi Selatan', 'SN', -5.147, 119.432, 21],
  ['Sulawesi Tenggara', 'SG', -3.995, 122.514, 8],
  ['Gorontalo', 'GO', 0.543, 123.056, 5],
  ['Sulawesi Barat', 'SR', -2.676, 118.887, 5],
  ['Maluku', 'MA', -3.695, 128.181, 8],
  ['Maluku Utara', 'MU', 0.789, 127.384, 12],
  ['Papua Barat', 'PB', -0.865, 134.061, 10],
  ['Papua', 'PA', -2.533, 140.717, 8],
]

function buildProvinsiAndKantor() {
  const provinsi = []
  const kantor = []
  let provId = 1
  let kantorId = 1

  PROVINSI_ROWS.forEach(([nama, kode, lat, lng, jumlahKantor]) => {
    const rnd = seededRandom(provId * 101 + 7)
    const totalBidang = jumlahKantor * Math.round(9000 + rnd() * 4000)
    const totalAnomali = Math.round(totalBidang * (0.07 + rnd() * 0.04))

    provinsi.push({ id: provId, nama, kode, lat, lng, jumlah_kantor: jumlahKantor, total_bidang: totalBidang, total_anomali: totalAnomali })

    const jumlahSampelKantor = Math.max(1, Math.min(4, Math.ceil(jumlahKantor / 8)))
    for (let i = 0; i < jumlahSampelKantor; i++) {
      const jitterLat = lat + (rnd() - 0.5) * 0.16
      const jitterLng = lng + (rnd() - 0.5) * 0.16
      const totalBidangKantor = Math.round(8000 + rnd() * 7000)
      const totalAnomaliKantor = Math.round(totalBidangKantor * (0.07 + rnd() * 0.05))

      kantor.push({
        id: kantorId,
        provinsi_id: provId,
        provinsi: { id: provId, nama },
        nama: i === 0 ? `Kantor Pertanahan Kota ${nama}` : `Kantor Pertanahan Kabupaten ${nama} ${i + 1}`,
        kabupaten_kota: i === 0 ? `Kota ${nama}` : `Kabupaten ${nama} ${i + 1}`,
        tipe: i === 0 ? 'Kantor Wilayah' : 'Kabupaten/Kota',
        lat: jitterLat,
        lng: jitterLng,
        total_bidang: totalBidangKantor,
        total_anomali: totalAnomaliKantor,
        persentase_anomali: +((totalAnomaliKantor / totalBidangKantor) * 100).toFixed(2),
      })
      kantorId++
    }
    provId++
  })

  return { provinsi, kantor }
}

const { provinsi: PROVINSI, kantor: KANTOR_BPN } = buildProvinsiAndKantor()

export function getProvinsiList() {
  return [...PROVINSI].sort((a, b) => b.jumlah_kantor - a.jumlah_kantor)
}

export function getKantorList(params = {}) {
  if (params.provinsi_id) {
    return KANTOR_BPN.filter((k) => String(k.provinsi_id) === String(params.provinsi_id))
  }
  return KANTOR_BPN
}

export function getKantorDetail(id) {
  const kantor = KANTOR_BPN.find((k) => String(k.id) === String(id))
  if (!kantor) return null

  const rnd = seededRandom(kantor.id * 7919 + 13)
  const jenisNama = ['Overlap - Gap', 'Tidak pada Posisi Sebenarnya', 'Area Non-Bidang (Tutupan Lahan)', 'Perbedaan Luas SU & Geometri', 'Anomali Luas']
  const bidang = []

  for (let i = 0; i < 28; i++) {
    const isAnomali = rnd() < 0.35
    const plat = kantor.lat + (rnd() - 0.5) * 0.05
    const plng = kantor.lng + (rnd() - 0.5) * 0.05
    const tingkat = isAnomali ? ['tinggi', 'sedang', 'rendah'][Math.floor(rnd() * 3)] : 'tidak_ada'
    const luasSu = Math.round(80 + rnd() * 800)
    const selisihPersen = isAnomali ? +(3 + rnd() * 18).toFixed(2) : +(rnd() * 1.2).toFixed(2)
    const sign = rnd() > 0.5 ? 1 : -1
    const luasGeometri = +(luasSu * (1 + (selisihPersen / 100) * sign)).toFixed(2)

    bidang.push({
      id: i + 1,
      nib: `${String(Math.floor(10 + rnd() * 80)).padStart(2, '0')}.${String(Math.floor(1 + rnd() * 20)).padStart(2, '0')}.${String(Math.floor(100 + rnd() * 800)).padStart(4, '0')}.${String(Math.floor(1000 + rnd() * 90000)).padStart(5, '0')}`,
      status_anomali: isAnomali ? 'anomali' : 'sehat',
      tingkat_keparahan: tingkat,
      jenis_anomali: isAnomali ? jenisNama[Math.floor(rnd() * jenisNama.length)] : null,
      luas_su: luasSu,
      luas_geometri: luasGeometri,
      selisih_persen: selisihPersen,
      center_lat: plat,
      center_lng: plng,
      geometry: buildPolygon(plat, plng, 0.0003 + rnd() * 0.0005, rnd),
    })
  }

  return {
    kantor,
    ringkasan: {
      total_bidang_sampel: bidang.length,
      total_anomali_sampel: bidang.filter((b) => b.status_anomali === 'anomali').length,
    },
    bidang,
  }
}

// ---------------------------------------------------------------------
// Ringkasan publik untuk panel "Informasi Deteksi Anomali" pada Beranda.
// ---------------------------------------------------------------------

const RINGKASAN_PER_PERIODE = {
  bulan_ini: {
    label: 'Bulan Ini',
    total_deteksi: 7842,
    risiko_tinggi: 1248,
    risiko_sedang: 2316,
    risiko_rendah: 4278,
    selesai_ditangani: 3145,
    top_lokasi: [
      { nama: 'Kota Bekasi, Jawa Barat', jumlah: 236 },
      { nama: 'Kab. Bogor, Jawa Barat', jumlah: 198 },
      { nama: 'Kota Surabaya, Jawa Timur', jumlah: 176 },
      { nama: 'Kab. Tangerang, Banten', jumlah: 154 },
      { nama: 'Kota Medan, Sumatera Utara', jumlah: 143 },
    ],
  },
  minggu_ini: {
    label: 'Minggu Ini',
    total_deteksi: 1926,
    risiko_tinggi: 312,
    risiko_sedang: 587,
    risiko_rendah: 1027,
    selesai_ditangani: 704,
    top_lokasi: [
      { nama: 'Kota Bekasi, Jawa Barat', jumlah: 58 },
      { nama: 'Kab. Bogor, Jawa Barat', jumlah: 49 },
      { nama: 'Kota Surabaya, Jawa Timur', jumlah: 41 },
      { nama: 'Kab. Tangerang, Banten', jumlah: 37 },
      { nama: 'Kota Medan, Sumatera Utara', jumlah: 33 },
    ],
  },
  tahun_ini: {
    label: 'Tahun Ini',
    total_deteksi: 88420,
    risiko_tinggi: 14210,
    risiko_sedang: 26380,
    risiko_rendah: 47830,
    selesai_ditangani: 35760,
    top_lokasi: [
      { nama: 'Kota Bekasi, Jawa Barat', jumlah: 2640 },
      { nama: 'Kab. Bogor, Jawa Barat', jumlah: 2215 },
      { nama: 'Kota Surabaya, Jawa Timur', jumlah: 1978 },
      { nama: 'Kab. Tangerang, Banten', jumlah: 1704 },
      { nama: 'Kota Medan, Sumatera Utara', jumlah: 1589 },
    ],
  },
}

export function getRingkasanPublik(params = {}) {
  const periode = params.periode || 'bulan_ini'
  return RINGKASAN_PER_PERIODE[periode] || RINGKASAN_PER_PERIODE.bulan_ini
}

// ---------------------------------------------------------------------
// Sub-tab Analitik lainnya: Korelasi, Klaster Wilayah, Prediksi, Temporal.
// ---------------------------------------------------------------------

export function getAnalitikKorelasi() {
  return {
    deskripsi: 'Korelasi antara kepadatan bidang dan tingkat anomali per kecamatan',
    data: KECAMATAN.map((k) => ({
      kecamatan: k.nama,
      total_bidang: k.total_bidang,
      total_anomali: k.total_anomali,
      rasio_persen: k.total_bidang > 0 ? +((k.total_anomali / k.total_bidang) * 100).toFixed(2) : 0,
    })),
  }
}

export function getAnalitikKlaster() {
  return {
    deskripsi: 'Klaster wilayah berdasarkan pola anomali dominan',
    klaster: [
      { nama: 'Klaster Utara', dominan: 'Overlap - Gap', kecamatan: ['Ngaglik', 'Sleman'] },
      { nama: 'Klaster Timur', dominan: 'Tidak pada Posisi Sebenarnya', kecamatan: ['Kalasan', 'Berbah'] },
      { nama: 'Klaster Barat', dominan: 'Area Non-Bidang (Tutupan Lahan)', kecamatan: ['Godean', 'Minggir', 'Seyegan'] },
      { nama: 'Klaster Selatan', dominan: 'Perbedaan Luas SU & Geometri', kecamatan: ['Depok', 'Mlati'] },
    ],
  }
}

export function getAnalitikPrediksi() {
  return {
    deskripsi: 'Proyeksi tren anomali 6 bulan ke depan berdasarkan pola historis',
    proyeksi: [
      { bulan: 'Jul', perkiraan: 121500 },
      { bulan: 'Agu', perkiraan: 118200 },
      { bulan: 'Sep', perkiraan: 115800 },
      { bulan: 'Okt', perkiraan: 112100 },
      { bulan: 'Nov', perkiraan: 109300 },
      { bulan: 'Des', perkiraan: 105700 },
    ],
  }
}

export function getAnalitikTemporal() {
  return {
    deskripsi: 'Pola temporal deteksi dan penyelesaian anomali per bulan',
    data: TREND_ANOMALI,
  }
}

// ---------------------------------------------------------------------
// Tab lain pada Pengaturan: Threshold & Bobot, Pengguna, Hak Akses,
// Basemap, Integrasi.
// ---------------------------------------------------------------------

export function getThresholdList() {
  return JENIS_ANOMALI.map((j) => ({
    id: j.id,
    nama: j.nama,
    warna: j.warna,
    threshold_rendah: 3.0,
    threshold_sedang: 8.0,
    threshold_tinggi: 15.0,
  }))
}

export function getHakAkses() {
  // Cermin PengaturanController::hakAkses() — setiap validator adalah penilai, ditambah admin.
  const peran = ['Validator (penilai)', 'Admin']
  const baris = (label, v, a) => ({ label, akses: Object.fromEntries(peran.map((n, i) => [n, [v, a][i]])) })
  return {
    peran,
    izin: [
      baris('Menilai klaim di antrian sendiri (Bagian A)', true, true),
      baris('Mengisi konfirmasi titik lapangan yang ditugaskan (Bagian B)', true, true),
      baris('Melihat daftar antrian & progres', true, true),
      baris('Melihat penilaian orang lain, penanda kontrol/ganda, dan skor model', false, false),
      baris('Melihat konfigurasi sampel', true, true),
      baris('Mengubah konfigurasi sampel (seed, batch)', true, true),
      baris('Melihat hasil & rekap', true, true),
      baris('Mengelola akun pengguna & peran', false, true),
    ],
  }
}

export function getBasemapList() {
  return [
    { key: 'satelit', nama: 'Citra Satelit (Esri World Imagery)', deskripsi: 'Citra resolusi tinggi, cocok untuk identifikasi visual bidang.', aktif: true },
    { key: 'jalan', nama: 'Peta Jalan (OpenStreetMap)', deskripsi: 'Basemap vektor jalan & administrasi untuk navigasi umum.', aktif: false },
    { key: 'topografi', nama: 'Topografi (BIG)', deskripsi: 'Peta topografi dari Badan Informasi Geospasial.', aktif: false },
  ]
}

export function getIntegrasiList() {
  return {
    layanan: [
      { key: 'kkp', nama: 'KKP (Komputerisasi Kegiatan Pertanahan)', status: 'terhubung', terakhir_sinkron: '2024-06-14 09:00' },
      { key: 'satu_data', nama: 'Portal Satu Data Indonesia', status: 'terhubung', terakhir_sinkron: '2024-06-13 22:00' },
      { key: 'simtanas', nama: 'SIMTANAS', status: 'belum_terhubung', terakhir_sinkron: null },
      { key: 'webhook', nama: 'Webhook Notifikasi Kustom', status: 'belum_terhubung', terakhir_sinkron: null },
    ],
    api_key: 'bpn_live_sk_************************3f9a',
  }
}

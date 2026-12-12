// Tingkat keparahan anomali (USULAN, bukan ketentuan ATR/BPN) — sisi tampilan.
// Perhitungan kelas dilakukan SERVER (App\Support\Penilaian\Tingkat) memakai satu berkas ambang:
// config/ambang_tingkat.json. Jangan menanam angka ambang di komponen; ubah berkas itu saja.
// Berkas ini hanya memuat label, opsi saringan, dan pembantu tampilan.

export const LABEL_TINGKAT = {
  berat: 'Berat',
  sedang: 'Sedang',
  ringan: 'Ringan',
  tidak_diklasifikasi: 'Tidak diklasifikasi',
  tidak_terhitung: 'Tidak terhitung',
};

// [nilai query, label] — "tertahan" = klaim yang tidak diutamakan otomatis sebelum keputusan Kantah.
export const OPSI_TINGKAT = [
  ['berat', 'Berat'],
  ['sedang', 'Sedang'],
  ['ringan', 'Ringan'],
  ['tidak_diklasifikasi', 'Tidak diklasifikasi'],
  ['tidak_terhitung', 'Tidak terhitung'],
  ['tertahan', 'Tertahan dulu'],
];

// Urutan kolom/baris pada tabel rekap.
export const URUTAN_TINGKAT = ['berat', 'sedang', 'ringan', 'tidak_terhitung', 'tidak_diklasifikasi'];

export const labelTingkat = (tingkat, tingkatRinci) => {
  if (tingkatRinci === 'tidak_terhitung' || tingkat === 'tidak_terhitung') return LABEL_TINGKAT.tidak_terhitung;
  return LABEL_TINGKAT[tingkat] || '—';
};

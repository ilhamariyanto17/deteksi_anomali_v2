// Klasifikasi penanganan klaim anomali (menggantikan tingkat keparahan pada Daftar Antrian).
// Perhitungan dilakukan SERVER (App\Support\Penilaian\Penanganan); berkas ini hanya label & opsi tampilan.

export const LABEL_PENANGANAN = {
  cek_kantah: 'Perlu dicek Kantah',
  cleansing: 'Bisa diatasi cleansing',
  geser_sistematik: 'Bisa digeser (sistematik)',
  belum_ada_dasar: 'Belum ada dasar klasifikasi',
};

export const LABEL_RINGKAS_PENANGANAN = {
  cek_kantah: 'Cek Kantah',
  cleansing: 'Cleansing',
  geser_sistematik: 'Geser sistematik',
  belum_ada_dasar: 'Belum ada dasar',
};

// [nilai query, label] untuk saringan "Klasifikasi penanganan".
export const OPSI_PENANGANAN = [
  ['cek_kantah', LABEL_PENANGANAN.cek_kantah],
  ['cleansing', LABEL_PENANGANAN.cleansing],
  ['geser_sistematik', LABEL_PENANGANAN.geser_sistematik],
  ['belum_ada_dasar', LABEL_PENANGANAN.belum_ada_dasar],
  ['diubah_penilai', 'Diubah penilai'],
];

// Pilihan yang boleh dipilih penilai pada form (tanpa "diubah_penilai").
export const PILIHAN_PENILAI = OPSI_PENANGANAN.filter(([k]) => k !== 'diubah_penilai');

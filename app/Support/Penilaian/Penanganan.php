<?php

namespace App\Support\Penilaian;

/**
 * Klasifikasi PENANGANAN klaim anomali (menggantikan "tingkat keparahan" pada Daftar Antrian):
 * bukan seberapa parah, melainkan siapa/bagaimana anomali itu ditangani.
 *
 *  cek_kantah        Perlu dicek Kantah            (badge "Cek Kantah")
 *  cleansing         Bisa diatasi cleansing        (badge "Cleansing")
 *  geser_sistematik  Bisa digeser (sistematik)     (badge "Geser sistematik")
 *  belum_ada_dasar   Belum ada dasar klasifikasi   (badge "Belum ada dasar")
 *  + saringan khusus diubah_penilai: klaim yang klasifikasinya diubah penilai saat menilai.
 *
 * Klasifikasi sistem diturunkan dari JENIS anomali saja (tanpa hitung geometri), sehingga murah. Pemetaan di
 * bawah adalah USULAN mengikuti prototipe dashboard; ubah konstanta PETA_JENIS bila ketentuannya berubah.
 * Pergeseran "sistematik" (satu blok bergeser bersama) butuh data pergeseran yang belum tersimpan di aplikasi,
 * jadi untuk jenis shift hasil sistem selalu "non-sistematik · Cek Kantah"; kelas geser_sistematik hanya
 * muncul bila penilai yang memilihnya.
 */
final class Penanganan
{
    public const LABEL = [
        'cek_kantah' => 'Perlu dicek Kantah',
        'cleansing' => 'Bisa diatasi cleansing',
        'geser_sistematik' => 'Bisa digeser (sistematik)',
        'belum_ada_dasar' => 'Belum ada dasar klasifikasi',
    ];

    /** Teks ringkas pada lencana di tabel antrian. */
    public const LABEL_RINGKAS = [
        'cek_kantah' => 'Cek Kantah',
        'cleansing' => 'Cleansing',
        'geser_sistematik' => 'Geser sistematik',
        'belum_ada_dasar' => 'Belum ada dasar',
    ];

    /** Kode yang boleh dipilih penilai (disimpan di penilaian_kantah.penanganan_penilai). */
    public const KODE = ['cek_kantah', 'cleansing', 'geser_sistematik', 'belum_ada_dasar'];

    /** Nilai saringan yang sah (kode + "diubah_penilai"). */
    public const SARINGAN = ['cek_kantah', 'cleansing', 'geser_sistematik', 'belum_ada_dasar', 'diubah_penilai'];

    /** Klasifikasi sistem per jenis anomali (kode paket, lihat JenisPenilaian::PETA). */
    public const PETA_JENIS = [
        'overlap_gap' => 'cleansing',
        'luar_adm' => 'belum_ada_dasar',
        'shift' => 'cek_kantah',
        'luas_su' => 'cek_kantah',
        'luas_tidak_wajar' => 'cek_kantah',
        'non_bidang' => 'cek_kantah',
        'potong_tahu' => 'cek_kantah',
    ];

    /** Keterangan tambahan per jenis (tampil di depan label, mis. "non-sistematik · Cek Kantah"). */
    public const CATATAN_JENIS = [
        'shift' => 'non-sistematik',
    ];

    /** Klasifikasi sistem untuk satu jenis; jenis tak dikenal = belum ada dasar. */
    public static function sistem(string $jenis): string
    {
        return self::PETA_JENIS[$jenis] ?? 'belum_ada_dasar';
    }

    /** Jenis anomali yang secara sistem berklasifikasi $kode (untuk saringan SQL). @return string[] */
    public static function jenisUntuk(string $kode): array
    {
        return array_keys(array_filter(self::PETA_JENIS, fn (string $k) => $k === $kode));
    }

    /**
     * Hasil klasifikasi untuk satu klaim.
     *
     * @param  ?string  $dariPenilai  klasifikasi yang dipilih penilai (null = tidak diubah)
     * @return array{penanganan:string,penanganan_label:string,penanganan_ringkas:string,penanganan_catatan:?string,diubah_penilai:bool}
     */
    public static function hitung(string $jenis, ?string $dariPenilai = null): array
    {
        $sistem = self::sistem($jenis);
        $diubah = $dariPenilai !== null && in_array($dariPenilai, self::KODE, true) && $dariPenilai !== $sistem;
        $kode = $diubah ? $dariPenilai : $sistem;

        return [
            'penanganan' => $kode,
            'penanganan_label' => self::LABEL[$kode],
            'penanganan_ringkas' => self::LABEL_RINGKAS[$kode],
            'penanganan_catatan' => $diubah ? 'diubah penilai' : (self::CATATAN_JENIS[$jenis] ?? null),
            'diubah_penilai' => $diubah,
        ];
    }
}

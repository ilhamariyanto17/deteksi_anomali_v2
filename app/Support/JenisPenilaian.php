<?php

namespace App\Support;

/**
 * Pemetaan kode jenis anomali yang dipakai modul Penilaian Kantah / Survei
 * Lapangan (paket integrasi v4) ke kolom flag boolean di `shp_features`.
 *
 * Kode paket dan kode aplikasi berbeda untuk empat jenis:
 *   shift            <-> bidang_tdk_tepat   (anomali_bidang_tdk_tepat)
 *   luas_su          <-> luas_tdk_sesuai_su (anomali_luas_tdk_sesuai_su)
 *   potong_tahu      <-> bentuk_tdk_seragam (anomali_bentuk_tdk_seragam)
 *   luas_tidak_wajar <-> luas_tdk_wajar     (anomali_luas_tdk_wajar)
 *
 * Jenis duplikat (id/nib/geometri duplikat) sengaja tidak termasuk, sesuai
 * spesifikasi yang hanya membahas 7 jenis anomali atribut.
 */
final class JenisPenilaian
{
    /** kode paket => [kolom flag shp_features, kode jenis aplikasi, label] */
    public const PETA = [
        'overlap_gap' => ['anomali_overlap_gap', 'overlap_gap', 'Overlap/Gap'],
        'non_bidang' => ['anomali_non_bidang', 'non_bidang', 'Non Bidang'],
        'luar_adm' => ['anomali_luar_adm', 'luar_adm', 'Di Luar ADM'],
        'shift' => ['anomali_bidang_tdk_tepat', 'bidang_tdk_tepat', 'Bidang Tidak Tepat/Shift'],
        'luas_su' => ['anomali_luas_tdk_sesuai_su', 'luas_tdk_sesuai_su', 'Luas Tidak Sesuai SU'],
        'potong_tahu' => ['anomali_bentuk_tdk_seragam', 'bentuk_tdk_seragam', 'Bentuk Seragam/Potong Tahu'],
        'luas_tidak_wajar' => ['anomali_luas_tdk_wajar', 'luas_tdk_wajar', 'Luas Tidak Wajar'],
    ];

    /** Jenis yang disampel pada Survei Lapangan (modifikasi). */
    public const JENIS_LAPANGAN = ['shift', 'luar_adm'];

    /** Keputusan penilai Kantah. */
    public const KEPUTUSAN_KANTAH = ['terkonfirmasi', 'bukan', 'ragu_dokumen', 'ragu_lapangan'];

    /**
     * Jenis yang mensyaratkan bidang punya data SU agar tampak wajar. Bidang kontrol
     * yang disamarkan sebagai jenis ini hanya diambil dari bidang ber-`luas_su`;
     * kalau tidak, penilai bisa mengenali kontrol dari "Tidak ada SU".
     */
    public const KONTROL_BUTUH_SU = ['luas_su'];

    /** Penyebab yang dapat dipilih penilai (selaras PENYEBAB di shared/ui.jsx paket integrasi). */
    public const PENYEBAB = ['Kesalahan plotting', 'Data PTSL', 'Perubahan fisik', 'Ortofoto kurang jelas', 'Lainnya'];

    /** Status konfirmasi surveyor lapangan. */
    public const STATUS_LAPANGAN = ['terkonfirmasi', 'bukan', 'tidak_pasti'];

    public const STATUS_ANTRIAN = ['belum', 'sedang', 'selesai', 'ragu'];

    /** @return string[] */
    public static function semua(): array
    {
        return array_keys(self::PETA);
    }

    public static function valid(?string $kode): bool
    {
        return $kode !== null && isset(self::PETA[$kode]);
    }

    public static function label(string $kode): string
    {
        return self::PETA[$kode][2] ?? $kode;
    }

    /** Nama kolom flag boolean di shp_features untuk satu kode paket. */
    public static function kolom(string $kode): string
    {
        return self::PETA[$kode][0] ?? throw new \InvalidArgumentException("Jenis penilaian tidak dikenal: {$kode}");
    }

    /** Kode jenis aplikasi (ShpFeature::LABEL_JENIS_ANOMALI) untuk satu kode paket. */
    public static function kodeAplikasi(string $kode): string
    {
        return self::PETA[$kode][1] ?? throw new \InvalidArgumentException("Jenis penilaian tidak dikenal: {$kode}");
    }

    /** Kebalikan: kode aplikasi (mis. bidang_tdk_tepat) => kode paket (shift). */
    public static function dariKodeAplikasi(string $kodeAplikasi): ?string
    {
        foreach (self::PETA as $kode => [, $app]) {
            if ($app === $kodeAplikasi) {
                return $kode;
            }
        }

        return null;
    }

    /** Daftar kolom flag semua jenis — dipakai untuk mendeteksi bidang "kontrol" (tanpa anomali). */
    public static function semuaKolom(): array
    {
        return array_map(fn (array $p) => $p[0], array_values(self::PETA));
    }

    /**
     * Status antrian turunan dari keputusan penilai Kantah:
     * terkonfirmasi/bukan => selesai; ragu_* => ragu.
     */
    public static function statusAntrianDariKeputusan(string $keputusan): string
    {
        return match ($keputusan) {
            'terkonfirmasi', 'bukan' => 'selesai',
            'ragu_dokumen', 'ragu_lapangan' => 'ragu',
            default => throw new \InvalidArgumentException("Keputusan tidak dikenal: {$keputusan}"),
        };
    }

    /** Status antrian turunan dari status konfirmasi lapangan. */
    public static function statusAntrianDariLapangan(string $status): string
    {
        return match ($status) {
            'terkonfirmasi', 'bukan' => 'selesai',
            'tidak_pasti' => 'ragu',
            default => throw new \InvalidArgumentException("Status lapangan tidak dikenal: {$status}"),
        };
    }

    /** Penilaian lebih cepat dari ambang ini ditandai untuk ditinjau validator (spesifikasi A.3). */
    public const AMBANG_CEPAT_DETIK = 5;

    public static function terlaluCepat(?int $durasiDetik): bool
    {
        return $durasiDetik !== null && $durasiDetik < self::AMBANG_CEPAT_DETIK;
    }
}

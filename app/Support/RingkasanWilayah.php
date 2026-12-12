<?php

namespace App\Support;

use Illuminate\Support\Facades\DB;
use InvalidArgumentException;

/**
 * Menghitung & menyimpan tabel `ringkasan_wilayah` (jumlah bidang tanah per
 * wilayah) untuk peta Beranda publik.
 *
 * Dipanggil dari RingkasanBeranda::hitungDataset(), jadi otomatis ikut jalan:
 *  - setelah impor bidang tanah (ShpImportService::proses()),
 *  - oleh `php artisan beranda:bangun-ringkasan` (semua dataset / --dataset=ID),
 *  - oleh `anomali:hitung-ulang`.
 *
 * Definisi hitungan SAMA dengan RingkasanBeranda: hanya baris ber-geometri
 * (geom NOT NULL), supaya total di peta = total di panel Ringkasan Bidang Tanah.
 */
class RingkasanWilayah
{
    public const TABEL = 'ringkasan_wilayah';

    /** Hapus + isi ulang ringkasan SATU dataset untuk SATU sumber, dalam satu transaksi. */
    public static function hitungDataset(int $datasetId, string $sumber): void
    {
        $sql = self::sqlHitung($datasetId, $sumber);

        DB::transaction(function () use ($datasetId, $sumber, $sql) {
            DB::table(self::TABEL)
                ->where('dataset_id', $datasetId)
                ->where('sumber', $sumber)
                ->delete();

            DB::insert($sql);
        });
    }

    /** $sumber divalidasi terhadap daftar tetap; $datasetId di-cast ke int (tidak ada input pengguna di SQL). */
    public static function sqlHitung(int $datasetId, string $sumber): string
    {
        if (! isset(RingkasanBeranda::TABEL_PER_SUMBER[$sumber])) {
            throw new InvalidArgumentException("Sumber ringkasan tidak dikenal: {$sumber}");
        }
        $tabel = RingkasanBeranda::TABEL_PER_SUMBER[$sumber];
        $adaCenter = 'center_lat IS NOT NULL AND center_lng IS NOT NULL';

        return 'INSERT INTO '.self::TABEL
            .' (dataset_id, sumber, kode_wilayah, kecamatan, kelurahan, total, anomali, jumlah_titik, sum_lat, sum_lng, created_at, updated_at) '
            ."SELECT dataset_id, '{$sumber}', "
            ."COALESCE(LEFT(TRIM(kode_wilayah), 64), ''), "
            ."COALESCE(LEFT(UPPER(TRIM(kecamatan)), 254), ''), "
            ."COALESCE(LEFT(UPPER(TRIM(kelurahan)), 254), ''), "
            .'COUNT(*), '
            ."COUNT(*) FILTER (WHERE status_anomali = 'anomali'), "
            ."COUNT(*) FILTER (WHERE {$adaCenter}), "
            ."COALESCE(SUM(center_lat) FILTER (WHERE {$adaCenter}), 0), "
            ."COALESCE(SUM(center_lng) FILTER (WHERE {$adaCenter}), 0), "
            .'NOW(), NOW() '
            ."FROM {$tabel} WHERE dataset_id = ".(int) $datasetId.' AND geom IS NOT NULL '
            .'GROUP BY dataset_id, 3, 4, 5';
    }
}

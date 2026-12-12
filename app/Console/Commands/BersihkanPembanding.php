<?php

namespace App\Console\Commands;

use App\Services\PerbandinganDataLamaService;
use Illuminate\Console\Command;

/**
 * Membersihkan sisa data menu "Perbandingan Data Sebelum Cleansing" yang sudah kedaluwarsa.
 * Unggahan disimpan sementara: 120 menit (2 jam) setelah diunggah, data sebelum cleansing, hasil
 * perbandingan, dan catatan riwayatnya dihapus oleh command ini. Dijadwalkan tiap menit
 * di routes/console.php; juga bisa manual:
 *   php artisan pembanding:bersihkan          (hanya yang kedaluwarsa)
 *   php artisan pembanding:bersihkan --semua  (hapus SEMUA, termasuk yang belum kedaluwarsa)
 *
 * Catatan: folder ekstraksi sementara tetap dibersihkan oleh shp:bersihkan-temp.
 */
class BersihkanPembanding extends Command
{
    protected $signature = 'pembanding:bersihkan {--semua : Hapus SEMUA data pembanding termasuk yang belum kedaluwarsa}';

    protected $description = 'Hapus data pembanding (Perbandingan Data Sebelum Cleansing) yang kedaluwarsa (2 jam setelah unggah); --semua menghapus semuanya';

    public function handle(PerbandinganDataLamaService $service): int
    {
        if ($this->option('semua') && ! $this->confirm('Ini menghapus SEMUA SHP data sebelum cleansing beserta hasilnya (termasuk yang belum kedaluwarsa). Lanjutkan?', false)) {
            $this->warn('Dibatalkan.');

            return self::SUCCESS;
        }

        $n = $service->hapusKedaluwarsa((bool) $this->option('semua'));

        $this->info(sprintf('%d bidang pembanding, %d baris hasil, dan %d catatan riwayat dihapus.', $n['bidang'], $n['hasil'], $n['sesi']));

        return self::SUCCESS;
    }
}

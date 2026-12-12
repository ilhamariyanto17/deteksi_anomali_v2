<?php

namespace App\Console\Commands;

use App\Support\RingkasanBeranda;
use Illuminate\Console\Command;

/**
 * Membangun ulang tabel ringkasan Beranda (ringkasan_beranda).
 *
 *   php artisan beranda:bangun-ringkasan                 (semua dataset — WAJIB sekali setelah migrasi)
 *   php artisan beranda:bangun-ringkasan --dataset=12    (satu dataset_id saja)
 *
 * Dataset baru yang diunggah sesudahnya diperbarui otomatis oleh
 * ShpImportService; perintah ini hanya perlu dijalankan lagi kalau angkanya
 * terasa tidak sinkron (mis. setelah anomali:hitung-ulang atau restore database).
 */
class BangunRingkasanBeranda extends Command
{
    protected $signature = 'beranda:bangun-ringkasan
        {--dataset= : Hanya satu dataset_id (kosongkan untuk semua dataset)}';

    protected $description = 'Hitung ulang tabel ringkasan Beranda (ringkasan_beranda) dari shp_features, shp_features_validasi & shp_persil_cleansing';

    public function handle(): int
    {
        $mulai = microtime(true);

        if ($this->option('dataset') !== null && $this->option('dataset') !== '') {
            $id = (int) $this->option('dataset');
            RingkasanBeranda::hitungDataset($id);
            $this->info("Ringkasan dataset #{$id} selesai.");

            return self::SUCCESS;
        }

        $bar = null;
        $jumlah = RingkasanBeranda::bangunUlangSemua(function (int $id, string $sumber, int $ke, int $dari) use (&$bar) {
            $bar ??= $this->output->createProgressBar($dari);
            $bar->advance();
        });
        $bar?->finish();
        $this->newLine();

        $this->info(sprintf('Selesai: %d dataset diproses dalam %.1f detik.', $jumlah, microtime(true) - $mulai));

        return self::SUCCESS;
    }
}

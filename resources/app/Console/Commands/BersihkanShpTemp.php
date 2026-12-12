<?php

namespace App\Console\Commands;

use Illuminate\Console\Command;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Storage;

/**
 * Membersihkan sisa folder ekstraksi sementara (storage/app/tmp/shp-*) yang
 * seharusnya sudah dihapus otomatis oleh ShpImportService::proses() lewat
 * blok finally-nya, tapi bisa tertinggal kalau proses importnya mati paksa
 * di tengah jalan (worker di-kill karena timeout / kehabisan memori saat
 * membaca file SHP besar) — pada kasus itu blok finally PHP tidak sempat
 * jalan sama sekali, jadi folder ekstraksinya (bisa ratusan MB per folder)
 * menumpuk terus tanpa pernah dibersihkan.
 *
 * Jadwalkan lewat scheduler (lihat routes/console.php) supaya jalan otomatis,
 * atau jalankan manual:
 *   php artisan shp:bersihkan-temp             (hapus folder umur > 3 jam)
 *   php artisan shp:bersihkan-temp --semua      (hapus SEMUA folder temp, paksa)
 *   php artisan shp:bersihkan-temp --jam=1      (ubah ambang umur, dalam jam)
 */
class BersihkanShpTemp extends Command
{
    protected $signature = 'shp:bersihkan-temp {--jam=3 : Hapus folder yang lebih tua dari N jam} {--semua : Hapus semua folder temp tanpa cek umur}';

    protected $description = 'Bersihkan folder ekstraksi sementara SHP (storage/app/tmp/shp-*) yang tertinggal dari proses import yang gagal/terhenti paksa';

    public function handle(): int
    {
        $root = storage_path('app/tmp');

        if (! File::isDirectory($root)) {
            $this->info('Tidak ada folder storage/app/tmp — tidak ada yang perlu dibersihkan.');

            return self::SUCCESS;
        }

        $ambangDetik = ((int) $this->option('jam')) * 3600;
        $paksa = (bool) $this->option('semua');

        $folders = collect(File::directories($root))
            ->filter(fn (string $dir) => str_starts_with(basename($dir), 'shp-'));

        $dihapus = 0;
        $ukuranDihapus = 0;

        foreach ($folders as $dir) {
            $umurDetik = time() - File::lastModified($dir);
            if (! $paksa && $umurDetik < $ambangDetik) {
                continue;
            }

            $ukuranDihapus += $this->hitungUkuran($dir);
            File::deleteDirectory($dir);
            $dihapus++;
        }

        $this->info(sprintf(
            '%d folder temp dihapus (%s).',
            $dihapus,
            $this->formatUkuran($ukuranDihapus)
        ));

        return self::SUCCESS;
    }

    private function hitungUkuran(string $dir): int
    {
        $total = 0;
        foreach (File::allFiles($dir) as $file) {
            $total += $file->getSize();
        }

        return $total;
    }

    private function formatUkuran(int $bytes): string
    {
        if ($bytes >= 1024 ** 3) {
            return round($bytes / 1024 ** 3, 2).' GB';
        }
        if ($bytes >= 1024 ** 2) {
            return round($bytes / 1024 ** 2, 2).' MB';
        }

        return round($bytes / 1024, 2).' KB';
    }
}

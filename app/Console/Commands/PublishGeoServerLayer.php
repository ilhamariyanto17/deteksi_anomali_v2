<?php

namespace App\Console\Commands;

use App\Support\GeoServerPublisher;
use Illuminate\Console\Command;

/**
 * Menghubungkan tabel bidang tanah di PostgreSQL/PostGIS ke GeoServer:
 * membuat workspace (jika belum ada), membuat PostGIS Data Store, lalu
 * mem-publish layernya sehingga otomatis tersedia sebagai WMS (render massal
 * bidang tanah) & WFS (ambil satu fitur, mis. saat baris tabel diklik).
 *
 * Mendukung DUA target/tabel (lihat App\Support\GeoServerPublisher):
 *  - shp_features            (data checker, DEFAULT — perilaku lama, tidak berubah)
 *  - shp_features_validasi   (data validator)
 *  - shp_persil_cleansing    (persil tujuan impor "Data Cleansing")
 *  - shp_titik               (data pendukung POINT: titik overlap/gap)
 *  - shp_vektor              (data pendukung LINE: vektor garis)
 *
 * Jalankan setelah migrasi PostGIS berhasil (kolom `geom` sudah ada & terisi)
 * dan server GeoServer sudah berjalan:
 *
 *   php artisan geoserver:publish-layer                # hanya shp_features (default, sama seperti sebelumnya)
 *   php artisan geoserver:publish-layer validasi        # hanya shp_features_validasi
 *   php artisan geoserver:publish-layer cleansing       # hanya shp_persil_cleansing
 *   php artisan geoserver:publish-layer titik           # hanya shp_titik (titik overlap/gap)
 *   php artisan geoserver:publish-layer vektor          # hanya shp_vektor (vektor garis)
 *   php artisan geoserver:publish-layer --semua         # semuanya sekaligus
 *
 * Idempotent — aman dijalankan berulang kali (mis. tiap deploy) untuk
 * memastikan konfigurasi GeoServer tetap sinkron dengan config/geoserver.php.
 *
 * CATATAN: mem-publish layer 'validasi' di sini HANYA membuatnya tersedia di
 * GeoServer (WMS/WFS bisa dipanggil langsung). Menampilkannya di peta admin
 * (frontend) adalah langkah terpisah — update PetaController::layers() untuk
 * ikut mengirim konfigurasi layer ini ke frontend, lihat catatan di
 * config/geoserver.php.
 */
class PublishGeoServerLayer extends Command
{
    protected $signature = 'geoserver:publish-layer
        {target=asli : Target yang dipublish: "asli" (shp_features), "validasi" (shp_features_validasi), "pembanding" (shp_features_pembanding), "cleansing" (shp_persil_cleansing), "titik" (shp_titik), atau "vektor" (shp_vektor)}
        {--semua : Publish SEMUA target sekaligus (asli, validasi, pembanding, cleansing, titik & vektor), mengabaikan argumen target}
        {--sinkron : Hapus & buat ulang layer agar daftar kolomnya sama dengan tabel (setelah kolom di-rename/ditambah)}';

    protected $description = 'Publish tabel shp_features, shp_features_validasi, shp_persil_cleansing, shp_titik dan/atau shp_vektor (PostGIS) sebagai layer WMS/WFS di GeoServer';

    public function handle(GeoServerPublisher $publisher): int
    {
        $targets = $this->option('semua') ? ['asli', 'validasi', 'pembanding', 'cleansing', 'titik', 'vektor'] : [$this->argument('target')];

        foreach ($targets as $target) {
            if (! in_array($target, ['asli', 'validasi', 'pembanding', 'cleansing', 'titik', 'vektor'], true)) {
                $this->error("Target tidak dikenal: '{$target}'. Gunakan 'asli', 'validasi', 'pembanding', 'cleansing', 'titik', atau 'vektor'.");

                return self::FAILURE;
            }
        }

        $base = rtrim((string) config('geoserver.base_url'), '/');
        $workspace = config('geoserver.workspace');

        foreach ($targets as $target) {
            $layerKey = match ($target) {
                'validasi' => 'layer_validasi',
                'pembanding' => 'layer_pembanding',
                'cleansing' => 'layer_persil_cleansing',
                'titik' => 'layer_titik',
                'vektor' => 'layer_vektor',
                default => 'layer',
            };
            $tabel = match ($target) {
                'validasi' => 'shp_features_validasi',
                'pembanding' => 'shp_features_pembanding',
                'cleansing' => 'shp_persil_cleansing',
                'titik' => 'shp_titik',
                'vektor' => 'shp_vektor',
                default => 'shp_features',
            };

            $this->info("Menghubungkan {$tabel} ke GeoServer sebagai PostGIS Data Store (target: {$target})...");

            try {
                foreach (($this->option('sinkron') ? $publisher->sinkronkan($target) : $publisher->publish($target)) as $langkah) {
                    $this->line("  - {$langkah}");
                }
            } catch (\Throwable $e) {
                $this->error('Gagal: '.$e->getMessage());
                $this->warn('Pastikan GEOSERVER_URL/GEOSERVER_REST_URL, GEOSERVER_USERNAME, dan GEOSERVER_PASSWORD di .env sudah benar, dan server GeoServer sudah menyala.');

                return self::FAILURE;
            }

            $qualified = $workspace.':'.config("geoserver.{$layerKey}");

            $this->newLine();
            $this->info("Layer '{$target}' berhasil dipublish:");
            $this->line("  WMS  : {$base}/{$workspace}/wms?service=WMS&version=1.1.0&request=GetMap&layers={$qualified}");
            $this->line("  WFS  : {$base}/{$workspace}/wfs?service=WFS&version=2.0.0&request=GetFeature&typeName={$qualified}&outputFormat=application/json");
            $this->newLine();
        }

        return self::SUCCESS;
    }
}
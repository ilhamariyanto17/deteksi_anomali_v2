<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * TAHAP 1 — Persiapan skema untuk persil ber-ID kembar.
 *
 * Sebelumnya kolom `id` (primary key, string) diisi LANGSUNG dari kolom ID di
 * SHP, sehingga ID kembar membuat seluruh file ditolak (lihat
 * ShpImportService::validasiIdBelumAda()). Sekarang ID kembar harus ikut masuk
 * ke dashboard sebagai anomali.
 *
 * Caranya: ID asli dari SHP dipisah dari PK internal.
 *  - `id`                  tetap PK string yang UNIK (tidak diubah di migrasi ini),
 *                          jadi GeoServer, peta, dan Validator tidak terpengaruh.
 *  - `shp_id`              ID Persil ASLI dari SHP. BOLEH kembar. Di-index.
 *  - `anomali_id_duplikat` flag boolean (pola yang sama dengan kolom anomali_*
 *                          lain, supaya bisa dipakai CQL_FILTER di peta).
 *  - `grup_duplikat`       penanda baris-baris yang saling kembar (isinya shp_id),
 *                          dipakai dashboard untuk menghitung PERSIL terdampak,
 *                          bukan hanya jumlah baris.
 *
 * Migrasi ini TIDAK mengubah perilaku apa pun: kolom baru hanya ditambahkan dan
 * data lama di-backfill (shp_id = id). Kode impor baru diubah di tahap 3.
 *
 * Berlaku untuk kedua tabel: shp_features (checker) dan
 * shp_features_validasi (validator).
 */
return new class extends Migration
{
    private const TABEL = ['shp_features', 'shp_features_validasi'];

    public function up(): void
    {
        foreach (self::TABEL as $tabel) {
            if (! Schema::hasTable($tabel)) {
                continue;
            }

            Schema::table($tabel, function (Blueprint $table) use ($tabel) {
                if (! Schema::hasColumn($tabel, 'shp_id')) {
                    $table->string('shp_id', 80)->nullable()->index();
                }
                if (! Schema::hasColumn($tabel, 'anomali_id_duplikat')) {
                    $table->boolean('anomali_id_duplikat')->default(false)->index();
                }
                if (! Schema::hasColumn($tabel, 'grup_duplikat')) {
                    $table->string('grup_duplikat', 80)->nullable()->index();
                }
            });

            // Backfill: baris lama memakai id-nya sendiri sebagai ID asli SHP
            // (sebelumnya memang sama persis, dan dijamin unik).
            DB::statement("UPDATE {$tabel} SET shp_id = id WHERE shp_id IS NULL");
        }
    }

    public function down(): void
    {
        foreach (self::TABEL as $tabel) {
            if (! Schema::hasTable($tabel)) {
                continue;
            }

            Schema::table($tabel, function (Blueprint $table) use ($tabel) {
                foreach (['shp_id', 'anomali_id_duplikat', 'grup_duplikat'] as $kolom) {
                    if (Schema::hasColumn($tabel, $kolom)) {
                        $table->dropColumn($kolom);
                    }
                }
            });
        }
    }
};

<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Mengubah kolom `keterangan` di shp_features (checker) dan
 * shp_features_validasi (validator) menjadi TEXT (tanpa batas panjang),
 * menggantikan VARCHAR(20) / VARCHAR(254) sebelumnya. Aman dijalankan baik
 * sebelum maupun sesudah migrasi 000005. Data lama tidak berubah.
 */
return new class extends Migration
{
    private const TABEL = ['shp_features', 'shp_features_validasi'];

    public function up(): void
    {
        foreach (self::TABEL as $tabel) {
            if (Schema::hasTable($tabel) && Schema::hasColumn($tabel, 'keterangan')) {
                DB::statement("ALTER TABLE {$tabel} ALTER COLUMN keterangan TYPE TEXT");
            }
        }
    }

    public function down(): void
    {
        // Tidak dikembalikan otomatis: mempersempit ke VARCHAR bisa gagal
        // atau memotong isi yang sudah lebih panjang dari batas lama.
    }
};
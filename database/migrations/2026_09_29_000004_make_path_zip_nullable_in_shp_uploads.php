<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * ShpImportService::proses() SENGAJA tidak menyimpan file zip asli ke
 * storage (path_zip = null; saat diunduh, shapefile disusun ulang dari
 * GeoServer). Tapi migrasi awal create_shp_uploads_table mendefinisikan
 * path_zip sebagai NOT NULL, sehingga insert ke shp_uploads ditolak
 * (SQLSTATE[23502]). Migrasi ini membuat kolomnya boleh kosong. Data lama
 * (yang path_zip-nya terisi) tidak berubah.
 */
return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('shp_uploads') && Schema::hasColumn('shp_uploads', 'path_zip')) {
            DB::statement('ALTER TABLE shp_uploads ALTER COLUMN path_zip DROP NOT NULL');
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('shp_uploads') && Schema::hasColumn('shp_uploads', 'path_zip')) {
            // Baris dengan path_zip null diisi string kosong dulu agar SET NOT NULL tidak gagal.
            DB::statement("UPDATE shp_uploads SET path_zip = '' WHERE path_zip IS NULL");
            DB::statement('ALTER TABLE shp_uploads ALTER COLUMN path_zip SET NOT NULL');
        }
    }
};
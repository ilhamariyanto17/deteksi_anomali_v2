<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Menandai setiap baris shp_uploads dengan `tipe_data`: tabel MANA fitur hasil
 * upload ini disimpan — "checker" -> shp_features (perilaku lama/default,
 * jadi baris lama ikut di-backfill ke 'checker' lewat default di bawah),
 * "validator" -> shp_features_validasi (lihat migrasi
 * create_shp_features_validasi_table & ShpImportService::proses()).
 *
 * Tanpa kolom ini, tidak ada cara mengetahui tabel mana yang harus dibaca
 * ulang untuk satu upload tertentu (mis. untuk audit/debug re-impor).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('shp_uploads', function (Blueprint $table) {
            $table->enum('tipe_data', ['checker', 'validator'])->default('checker')->after('dataset_id');
        });
    }

    public function down(): void
    {
        Schema::table('shp_uploads', function (Blueprint $table) {
            $table->dropColumn('tipe_data');
        });
    }
};

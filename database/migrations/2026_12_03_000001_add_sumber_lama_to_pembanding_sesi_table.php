<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Menu "Perbandingan Data Sebelum Cleansing" kini membandingkan:
 *   - SEBELUM cleansing = data SHP project (shp_features) ATAU SHP yang diunggah sementara
 *     (bila project belum punya data sebelum cleansing);
 *   - SESUDAH cleansing = data hasil impor "Data Cleansing" (shp_persil_cleansing).
 *
 * Kolom sumber_lama mencatat asal sisi "sebelum cleansing" pada tiap sesi:
 *   'project'  = disalin dari shp_features project (tanpa unggah SHP)
 *   'unggahan' = SHP yang diunggah di menu ini (perilaku lama)
 * Sesi lama otomatis berstatus 'unggahan'.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('pembanding_sesi', function (Blueprint $table) {
            $table->string('sumber_lama', 10)->default('unggahan')->after('nama_file');
        });
    }

    public function down(): void
    {
        Schema::table('pembanding_sesi', function (Blueprint $table) {
            $table->dropColumn('sumber_lama');
        });
    }
};

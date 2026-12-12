<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Perbandingan kini memakai DUA pilihan yang berdiri sendiri:
 *   - data SEBELUM cleansing: project (shp_features) atau SHP unggahan;
 *   - data SESUDAH cleansing: project (shp_persil_cleansing).
 *
 * pembanding_sesi.dataset_id = project sumber data SESUDAH cleansing (tidak berubah artinya
 * untuk peta/pencocokan). Kolom baru dataset_sebelum_id = project sumber data SEBELUM
 * cleansing bila sumber_lama = 'project'; NULL bila sumber_lama = 'unggahan'.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('pembanding_sesi', function (Blueprint $table) {
            $table->unsignedBigInteger('dataset_sebelum_id')->nullable()->after('dataset_id');
        });
    }

    public function down(): void
    {
        Schema::table('pembanding_sesi', function (Blueprint $table) {
            $table->dropColumn('dataset_sebelum_id');
        });
    }
};

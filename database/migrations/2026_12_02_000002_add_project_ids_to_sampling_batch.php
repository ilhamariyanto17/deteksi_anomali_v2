<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Project (shp_datasets.id) yang dipilih ikut disampel pada konfigurasi sampel Penilaian Kantah.
 * NULL = semua project (perilaku lama), sehingga batch lama tetap valid dan seed tetap dapat direproduksi.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('sampling_batch', function (Blueprint $table) {
            $table->json('project_ids')->nullable()->after('target');
        });
    }

    public function down(): void
    {
        Schema::table('sampling_batch', function (Blueprint $table) {
            $table->dropColumn('project_ids');
        });
    }
};

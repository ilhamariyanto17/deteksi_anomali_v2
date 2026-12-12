<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Menautkan setiap kategori/dataset (project) ke SATU kantah pemiliknya.
 * Nullable supaya dataset lama (dibuat sebelum sistem kantah ada) tidak
 * pecah — tapi endpoint ImporShpController mewajibkan kantah_id terisi utk
 * dataset BARU yang dibuat oleh user ber-role "kantah".
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('shp_datasets', function (Blueprint $table) {
            $table->foreignId('kantah_id')->nullable()->after('id')
                ->constrained('kantah')->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('shp_datasets', function (Blueprint $table) {
            $table->dropConstrainedForeignId('kantah_id');
        });
    }
};

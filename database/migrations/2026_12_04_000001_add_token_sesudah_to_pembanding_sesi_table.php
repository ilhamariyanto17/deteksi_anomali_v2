<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Analisis Perbandingan Cleansing: sisi "sesudah cleansing" kini boleh berupa SHP yang diunggah sementara
 * (bila project belum punya data cleansing). Barisnya disimpan di shp_features_pembanding dengan token
 * tersendiri; token itu dicatat di sini. NULL = sisi sesudah cleansing memakai data cleansing project
 * (shp_persil_cleansing), seperti sebelumnya.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('pembanding_sesi', function (Blueprint $table) {
            $table->string('token_sesudah', 40)->nullable()->after('sumber_lama');
        });

    }

    public function down(): void
    {
        Schema::table('pembanding_sesi', function (Blueprint $table) {
            $table->dropColumn('token_sesudah');
        });
    }
};

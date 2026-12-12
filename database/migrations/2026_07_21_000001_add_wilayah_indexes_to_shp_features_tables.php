<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\Schema;

/**
 * Menambahkan index pada kolom `kecamatan` & `kelurahan` di kedua tabel
 * penyimpanan fitur (shp_features & shp_features_validasi) — dipakai oleh
 * ShpImportService::validasiWilayahBelumDiupload() yang menjalankan query
 * pencarian wilayah bentrok pada SETIAP upload. Tanpa index ini, query
 * tersebut melakukan full table scan yang makin lambat seiring jumlah
 * bidang tanah bertambah.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('shp_features', function ($table) {
            $table->index('kecamatan');
            $table->index('kelurahan');
        });

        Schema::table('shp_features_validasi', function ($table) {
            $table->index('kecamatan');
            $table->index('kelurahan');
        });
    }

    public function down(): void
    {
        Schema::table('shp_features', function ($table) {
            $table->dropIndex(['kecamatan']);
            $table->dropIndex(['kelurahan']);
        });

        Schema::table('shp_features_validasi', function ($table) {
            $table->dropIndex(['kecamatan']);
            $table->dropIndex(['kelurahan']);
        });
    }
};

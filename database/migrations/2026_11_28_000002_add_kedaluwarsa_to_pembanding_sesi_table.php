<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Riwayat "Perbandingan Data Lama" kembali SEMENTARA: data terhapus otomatis 120 menit
 * (2 jam) setelah diunggah (pembanding:bersihkan, dijadwalkan tiap menit).
 *
 * - pembanding_sesi mendapat kolom kedaluwarsa_pada supaya daftar riwayat bisa
 *   menyembunyikan yang sudah kedaluwarsa dan menampilkan sisa waktunya.
 * - Data lama yang sempat disimpan permanen (kedaluwarsa_pada = 9999-12-31) diberi
 *   batas baru: 120 menit dari sekarang, supaya tidak terhapus seketika saat migrasi.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('pembanding_sesi', function (Blueprint $table) {
            $table->timestamp('kedaluwarsa_pada')->nullable()->index()->after('diunggah_pada');
        });

        DB::statement("UPDATE pembanding_sesi SET kedaluwarsa_pada = NOW() + INTERVAL '120 minutes'");
        DB::statement("UPDATE shp_features_pembanding SET kedaluwarsa_pada = NOW() + INTERVAL '120 minutes' WHERE kedaluwarsa_pada >= '9999-01-01'");
        DB::statement("UPDATE pembanding_hasil SET kedaluwarsa_pada = NOW() + INTERVAL '120 minutes' WHERE kedaluwarsa_pada >= '9999-01-01'");
    }

    public function down(): void
    {
        Schema::table('pembanding_sesi', function (Blueprint $table) {
            $table->dropColumn('kedaluwarsa_pada');
        });

        DB::statement("UPDATE shp_features_pembanding SET kedaluwarsa_pada = '9999-12-31 23:59:59' WHERE kedaluwarsa_pada > NOW()");
        DB::statement("UPDATE pembanding_hasil SET kedaluwarsa_pada = '9999-12-31 23:59:59' WHERE kedaluwarsa_pada > NOW()");
    }
};

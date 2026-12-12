<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Menambahkan kode resmi Kemendagri/BPS (2 digit, mis. "32" untuk Jawa Barat) ke
 * tabel provinsis yang sudah ada, supaya bisa dipakai sebagai kunci penghubung ke
 * hierarki wilayah administratif baru (kabupaten_kotas -> wilayah_kecamatans ->
 * wilayah_desas) tanpa mengubah kolom yang sudah dipakai fitur lain (kode 2 huruf
 * custom di kolom "kode" tetap dibiarkan apa adanya agar tidak merusak PublikController
 * & ProvinsiKantorSeeder yang sudah ada).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('provinsis', function (Blueprint $table) {
            $table->string('kode_bps', 2)->nullable()->unique()->after('kode');
        });
    }

    public function down(): void
    {
        Schema::table('provinsis', function (Blueprint $table) {
            $table->dropColumn('kode_bps');
        });
    }
};

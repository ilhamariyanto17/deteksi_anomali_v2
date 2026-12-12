<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Menambahkan kolom `jenis_anomali` pada shp_features: daftar (array JSON)
 * kode kategori anomali yang terdeteksi pada satu baris bidang, mis.
 * ["overlap_gap", "luas_tdk_sesuai_su"] — satu bidang bisa punya lebih dari
 * satu jenis anomali sekaligus. Sebelumnya sistem hanya menyimpan
 * status_anomali ('sehat'/'anomali') & tingkat_keparahan yang murni dihitung
 * dari selisih luas tertulis vs luas peta — atribut OVERLAP_GA, BATAS_ADM,
 * LUAS_SU, LU_TDK_WAJ, NON_BIDANG, POTONGTAHU, BID_TDKTEP dari SHP tersimpan
 * di kolomnya masing-masing tapi tidak pernah dipakai untuk menentukan jenis
 * anomali yang tampil di UI.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('shp_features', function (Blueprint $table) {
            $table->json('jenis_anomali')->nullable()->after('tingkat_keparahan');
        });
    }

    public function down(): void
    {
        Schema::table('shp_features', function (Blueprint $table) {
            $table->dropColumn('jenis_anomali');
        });
    }
};

<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Menambahkan referensi wilayah kerja DEFAULT (provinsi + kabupaten/kota)
 * pada setiap kantah, mengacu ke tabel referensi nasional
 * wilayah_provinsis/kabupaten_kotas (lihat WilayahAdministratifSeeder).
 *
 * Tujuannya: halaman Peta admin untuk user role "kantah" TIDAK PERLU LAGI
 * memilih Provinsi secara manual — cukup otomatis terkunci ke wilayah kerja
 * kantah-nya sendiri (mis. kantah "Padasuka" -> otomatis Kabupaten Sumedang),
 * konsisten dengan isolasi data per kantah yang sudah ada untuk dataset/WMS
 * (lihat PetaController::layers()).
 *
 * Nullable & nullOnDelete: kantah lama yang belum diisi tetap valid (halaman
 * Peta akan fallback ke perilaku lama, pilih wilayah manual/nasional).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('kantah', function (Blueprint $table) {
            $table->foreignId('provinsi_id')->nullable()->after('wilayah')
                ->constrained('wilayah_provinsis')->nullOnDelete();
            $table->foreignId('kabupaten_kota_id')->nullable()->after('provinsi_id')
                ->constrained('kabupaten_kotas')->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('kantah', function (Blueprint $table) {
            $table->dropConstrainedForeignId('kabupaten_kota_id');
            $table->dropConstrainedForeignId('provinsi_id');
        });
    }
};

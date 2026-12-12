<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Kantor Pertanahan (Kantah) — unit kerja BPN yang menaungi satu wilayah
 * kerja tertentu (mis. "Kota Cimahi", "Padasuka"). Setiap user non-admin
 * ("role" = kantah) terikat pada SATU kantah (lihat migrasi users), dan
 * setiap kategori/dataset (shp_datasets) juga terikat pada satu kantah
 * (lihat migrasi berikutnya) — inilah yang membuat data ter-isolasi per
 * kantor: user kantah A tidak melihat project milik kantah B.
 *
 * "wilayah" sengaja berupa teks bebas (bukan foreign key ke tabel referensi
 * wilayah_kecamatans/kabupaten_kotas), karena cakupan kerja kantah di
 * lapangan bisa berupa level kota/kabupaten (mis. "Kota Cimahi") ATAU level
 * kecamatan/kelurahan (mis. "Padasuka") — dua level administratif berbeda
 * yang tidak selalu punya satu tabel referensi yang sama.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('kantah', function (Blueprint $table) {
            $table->id();
            $table->string('kode', 60)->unique(); // slug unik, mis. "cimahi", "padasuka"
            $table->string('nama');                // nama tampilan, mis. "Kantor Pertanahan Kota Cimahi"
            $table->string('wilayah')->nullable();  // deskripsi cakupan wilayah kerja, mis. "Kota Cimahi"
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('kantah');
    }
};

<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Referensi wilayah administratif Desa/Kelurahan (level 4, paling detail).
 *
 * CATATAN soal koordinat: tidak ada sumber data terbuka yang punya koordinat
 * resmi/hasil survei untuk ±82.000 desa/kelurahan se-Indonesia. Kolom
 * "koordinat_estimasi" = true menandai bahwa lat/lng baris itu digenerate
 * di sekitar titik pusat kecamatan induknya (bukan hasil survei) — supaya
 * jelas mana yang real vs perkiraan.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('wilayah_desas', function (Blueprint $table) {
            $table->id();
            $table->string('kode', 10)->unique(); // kode Kemendagri 10 digit
            $table->foreignId('kecamatan_id')->constrained('wilayah_kecamatans')->cascadeOnDelete();
            $table->string('nama');
            $table->decimal('lat', 10, 6);
            $table->decimal('lng', 10, 6);
            $table->boolean('koordinat_estimasi')->default(true);
            $table->timestamps();

            $table->index(['kecamatan_id', 'nama']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('wilayah_desas');
    }
};

<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Referensi wilayah administratif Kabupaten/Kota (level 2). Hanya kode, nama,
 * tipe (Kabupaten/Kota), dan koordinat titik pusat — tanpa kolom metrik.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('kabupaten_kotas', function (Blueprint $table) {
            $table->id();
            $table->string('kode', 4)->unique(); // kode Kemendagri 4 digit, mis. "3277"
            $table->foreignId('provinsi_id')->constrained('wilayah_provinsis')->cascadeOnDelete();
            $table->string('nama');
            $table->enum('tipe', ['Kabupaten', 'Kota'])->default('Kabupaten');
            $table->decimal('lat', 10, 6);
            $table->decimal('lng', 10, 6);
            $table->timestamps();

            $table->index(['provinsi_id', 'nama']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('kabupaten_kotas');
    }
};

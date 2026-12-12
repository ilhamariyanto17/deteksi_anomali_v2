<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Referensi wilayah administratif Kecamatan (level 3). Nama tabel sengaja
 * "wilayah_kecamatans" (BUKAN "kecamatans") supaya tidak bentrok dengan
 * tabel "kecamatans" yang sudah dipakai modul demo anomali Kab. Sleman.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('wilayah_kecamatans', function (Blueprint $table) {
            $table->id();
            $table->string('kode', 7)->unique(); // kode Kemendagri 7 digit, mis. "3277010"
            $table->foreignId('kabupaten_kota_id')->constrained('kabupaten_kotas')->cascadeOnDelete();
            $table->string('nama');
            $table->decimal('lat', 10, 6);
            $table->decimal('lng', 10, 6);
            $table->timestamps();

            $table->index(['kabupaten_kota_id', 'nama']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('wilayah_kecamatans');
    }
};

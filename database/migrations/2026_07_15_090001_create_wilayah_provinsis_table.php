<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Referensi wilayah administratif Provinsi (level 1) — TABEL BARU & TERPISAH
 * dari "provinsis" yang sudah ada (yang dipakai KantorBpn/PublikController
 * untuk metrik demo seperti jumlah_kantor/total_bidang/total_anomali).
 *
 * Tabel ini sengaja dibuat minimal: hanya kode resmi, nama, dan koordinat
 * titik pusat provinsi — belum ada kolom metrik apa pun (jumlah kantor,
 * total bidang, total anomali) sesuai permintaan. Kalau nanti dibutuhkan,
 * tinggal ditambah lewat migrasi baru atau relasi ke tabel lain.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('wilayah_provinsis', function (Blueprint $table) {
            $table->id();
            $table->string('kode', 2)->unique(); // kode Kemendagri/BPS 2 digit, mis. "32" = Jawa Barat
            $table->string('nama');
            $table->decimal('lat', 10, 6);
            $table->decimal('lng', 10, 6);
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('wilayah_provinsis');
    }
};

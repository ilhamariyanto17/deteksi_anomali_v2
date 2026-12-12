<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Tabel "kategori" data SHP, contoh: cimahi_a, cimahi_b, padasuka_a.
     * Satu dataset = satu kategori yang bisa menampung banyak riwayat upload
     * (shp_uploads) dan banyak fitur bidang tanah (shp_features).
     */
    public function up(): void
    {
        Schema::create('shp_datasets', function (Blueprint $table) {
            $table->id();
            $table->string('kode', 60)->unique(); // slug unik, mis. "cimahi_a"
            $table->string('nama');                // nama tampilan, mis. "Cimahi A"
            $table->string('wilayah')->nullable(); // mis. "Cimahi"
            $table->foreignId('kecamatan_id')->nullable()->constrained()->nullOnDelete();
            $table->text('deskripsi')->nullable();
            $table->unsignedInteger('total_upload')->default(0);
            $table->unsignedInteger('total_fitur')->default(0);
            $table->unsignedInteger('total_anomali')->default(0);
            $table->string('dibuat_oleh')->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('shp_datasets');
    }
};

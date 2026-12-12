<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Riwayat setiap kali file .zip (shp/dbf/shx/prj) diunggah untuk sebuah
     * dataset. File zip ASLI disimpan di storage (path_zip) agar bisa
     * didownload ulang kapan saja, terlepas dari data yang sudah diekstrak
     * ke shp_features.
     */
    public function up(): void
    {
        Schema::create('shp_uploads', function (Blueprint $table) {
            $table->id();
            $table->foreignId('dataset_id')->constrained('shp_datasets')->cascadeOnDelete();
            $table->string('nama_file_asli');
            $table->string('path_zip');          // path di storage disk, mis. shp-zip/cimahi_a/xxxx.zip
            $table->unsignedBigInteger('ukuran_bytes')->default(0);
            $table->string('crs_asal')->nullable(); // mis. EPSG:32748 (UTM 48S)
            $table->enum('status', ['diproses', 'berhasil', 'gagal'])->default('diproses');
            $table->text('pesan_error')->nullable();
            $table->unsignedInteger('jumlah_fitur')->default(0);
            $table->unsignedInteger('jumlah_anomali')->default(0);
            $table->string('diunggah_oleh')->nullable();
            $table->timestamp('diunggah_pada')->useCurrent();
            $table->timestamps();

            $table->index(['dataset_id', 'status']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('shp_uploads');
    }
};

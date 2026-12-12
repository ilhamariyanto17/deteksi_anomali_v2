<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Riwayat "Validasi dengan hasil ArcGIS": satu baris = satu hasil perbandingan yang disimpan pengguna.
 *
 * Perbandingan dikerjakan di browser, jadi yang disimpan adalah SNAPSHOT berkas (1) dan (2) (hanya kolom yang
 * dipakai) sebagai berkas JSON (gzip) di storage/app/validasi-arcgis, plus metadata & ringkasan di tabel ini
 * supaya daftar riwayat bisa tampil tanpa membuka berkas besar. Saat dibuka lagi, hasil dihitung ulang dari
 * snapshot dengan kode yang sama, sehingga tampilan identik dengan saat pertama kali dijalankan.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('validasi_arcgis_riwayat', function (Blueprint $table) {
            $table->id();
            $table->foreignId('kantah_id')->nullable()->constrained('kantah')->nullOnDelete();
            $table->foreignId('user_id')->nullable()->constrained('users')->nullOnDelete();

            $table->string('judul', 150);
            $table->string('mode_sumber', 10);            // project | unggah
            $table->string('dataset_kode', 60)->nullable();
            $table->string('sumber', 10)->nullable();     // sebelum | cleansing (hanya mode project)
            $table->string('nama_berkas_1')->nullable();
            $table->string('nama_berkas_2')->nullable();
            $table->unsignedInteger('jumlah_persil_1')->default(0);
            $table->unsignedInteger('jumlah_persil_2')->default(0);
            $table->unsignedInteger('pasang')->default(0);

            $table->json('ringkasan')->nullable();        // per jenis: a/b/c/d, kesepakatan, kappa
            $table->json('pasangan')->nullable();         // pasangan kolom sistem <-> ArcGIS yang dipakai

            $table->string('path_data');                  // relatif terhadap disk "local"
            $table->boolean('gzip')->default(true);
            $table->unsignedBigInteger('ukuran_bytes')->default(0);

            $table->timestamps();
            $table->index(['kantah_id', 'created_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('validasi_arcgis_riwayat');
    }
};

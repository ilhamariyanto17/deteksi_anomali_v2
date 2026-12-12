<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Tabel ringkasan JUMLAH BIDANG TANAH per wilayah administratif, dipakai peta
 * Beranda publik (landing page) yang berganti level mengikuti zoom:
 *   zoom out -> per Provinsi, zoom tengah -> per Kabupaten/Kota, zoom in -> per Desa.
 *
 * Sama seperti ringkasan_beranda: angkanya dihitung SEKALI saat impor (lihat
 * App\Support\RingkasanWilayah, dipanggil dari RingkasanBeranda::hitungDataset),
 * supaya peta publik tidak meng-COUNT ulang jutaan baris shp_features tiap dibuka.
 *
 * Satu baris = satu kombinasi (dataset, sumber, kode_wilayah, kecamatan, kelurahan).
 * Provinsi/Kab-Kota diturunkan dari awalan kode_wilayah (2 / 4 digit pertama);
 * level desa memakai nama kecamatan/kelurahan dari atribut SHP + rata-rata center
 * bidang (sum_lat/sum_lng dibagi jumlah_titik) sebagai posisi marker.
 *
 * Setelah migrasi, isi dengan:  php artisan beranda:bangun-ringkasan
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('ringkasan_wilayah', function (Blueprint $table) {
            $table->id();
            $table->foreignId('dataset_id')->constrained('shp_datasets')->cascadeOnDelete();
            $table->string('sumber', 10);                        // checker | validasi

            $table->string('kode_wilayah', 64)->default('');
            $table->string('kecamatan', 254)->default('');       // UPPER(TRIM()) supaya variasi huruf besar/kecil menyatu
            $table->string('kelurahan', 254)->default('');

            $table->unsignedBigInteger('total')->default(0);
            $table->unsignedBigInteger('anomali')->default(0);
            $table->unsignedBigInteger('jumlah_titik')->default(0); // bidang yang punya center_lat & center_lng
            $table->double('sum_lat')->default(0);
            $table->double('sum_lng')->default(0);

            $table->timestamps();

            // Tidak dibuat UNIQUE: baris dataset dihapus lalu diisi ulang dalam satu
            // transaksi, dan kolom teks panjang membuat indeks unik terlalu besar.
            $table->index(['sumber', 'dataset_id']);
            $table->index(['sumber', 'kode_wilayah']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('ringkasan_wilayah');
    }
};

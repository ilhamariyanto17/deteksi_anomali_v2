<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Tabel ringkasan untuk Beranda (dashboard).
 *
 * Beranda dulu menghitung ulang belasan agregat (COUNT, FILTER, regex pada
 * kolom keterangan) langsung dari jutaan baris shp_features /
 * shp_features_validasi setiap kali dibuka. Sekarang angka-angka itu dihitung
 * SEKALI saat data diunggah (lihat App\Support\RingkasanBeranda) dan disimpan
 * di sini; Beranda tinggal menjumlahkan beberapa baris ringkasan.
 *
 * Satu baris = satu kombinasi (dataset, sumber, bulan impor):
 *   - sumber : 'checker' (shp_features) atau 'validasi' (shp_features_validasi)
 *   - bulan  : tanggal awal bulan dari created_at baris fitur (untuk grafik tren)
 * Semua kolom angka adalah jumlah baris fitur yang punya geometri (geom NOT NULL)
 * dalam kombinasi tsb — sama dengan filter punyaGeometri() yang dipakai Beranda.
 *
 * Baris ikut terhapus otomatis saat dataset dihapus (cascadeOnDelete).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('ringkasan_beranda', function (Blueprint $table) {
            $table->id();
            $table->foreignId('dataset_id')->constrained('shp_datasets')->cascadeOnDelete();
            $table->string('sumber', 10);                       // checker | validasi
            $table->date('bulan');                              // awal bulan created_at; 1900-01-01 = tanpa tanggal

            $table->unsignedBigInteger('total')->default(0);
            $table->unsignedBigInteger('sehat')->default(0);
            $table->unsignedBigInteger('anomali')->default(0);

            // Jumlah bidang per jenis anomali (flag boolean anomali_* di tabel fitur).
            $table->unsignedBigInteger('j_overlap_gap')->default(0);
            $table->unsignedBigInteger('j_non_bidang')->default(0);
            $table->unsignedBigInteger('j_luar_adm')->default(0);
            $table->unsignedBigInteger('j_bidang_tdk_tepat')->default(0);
            $table->unsignedBigInteger('j_luas_tdk_sesuai_su')->default(0);
            $table->unsignedBigInteger('j_bentuk_tdk_seragam')->default(0);
            $table->unsignedBigInteger('j_luas_tdk_wajar')->default(0);

            // Rincian bidang tidak tepat (dari kolom keterangan).
            $table->unsignedBigInteger('tt_sistematik')->default(0);
            $table->unsignedBigInteger('tt_non_sistematik')->default(0);

            // Rincian overlap & gap menurut cara perbaikan (dari kolom keterangan).
            $table->unsignedBigInteger('og_overlap_total')->default(0);
            $table->unsignedBigInteger('og_overlap_manual')->default(0);
            $table->unsignedBigInteger('og_overlap_otomatis')->default(0);
            $table->unsignedBigInteger('og_gap_total')->default(0);
            $table->unsignedBigInteger('og_gap_manual')->default(0);
            $table->unsignedBigInteger('og_gap_otomatis')->default(0);

            $table->timestamp('terakhir_update')->nullable();   // MAX(updated_at) fitur di kombinasi ini
            $table->timestamp('dihitung_pada')->nullable();     // kapan ringkasan ini dihitung
            $table->timestamps();

            $table->unique(['dataset_id', 'sumber', 'bulan']);
            $table->index(['sumber', 'bulan']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('ringkasan_beranda');
    }
};

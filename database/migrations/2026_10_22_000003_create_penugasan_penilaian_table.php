<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Antrian Penilaian Kantah. Aplikasi ini TIDAK punya tabel "klaim": klaim =
 * pasangan (bidang di shp_features, jenis anomali). Satu baris di sini adalah
 * satu klaim yang ditugaskan ke SATU penilai, dan id-nya dipakai sebagai id
 * klaim di API ("K-{id}").
 *
 * Item penilaian ganda = dua baris dengan `grup_klaim` yang sama dan `penilai_id`
 * berbeda. Karena id baris berbeda, penilai tidak bisa mengenali bahwa itemnya
 * dinilai orang lain juga (aturan buta).
 *
 * feature_id TIDAK diberi foreign key: shp_features ikut terhapus bila dataset
 * diimpor ulang/dihapus, sementara penilaian yang sudah dikerjakan tidak boleh
 * ikut hilang. Kolom nib/desa/kecamatan/dataset_id disimpan sebagai salinan.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('penugasan_penilaian', function (Blueprint $table) {
            $table->id();
            $table->string('batch_id', 30);
            $table->foreign('batch_id')->references('id')->on('sampling_batch')->cascadeOnDelete();

            $table->string('feature_id', 120);
            $table->unsignedBigInteger('dataset_id')->nullable();
            $table->foreignId('kantah_id')->nullable()->constrained('kantah')->nullOnDelete();
            $table->string('nib', 100)->nullable();
            $table->string('desa', 254)->nullable();
            $table->string('kecamatan', 254)->nullable();

            $table->string('jenis', 30);                    // kode jenis paket (lihat App\Support\JenisPenilaian)
            $table->boolean('is_kontrol')->default(false);  // TIDAK PERNAH dikirim ke penilai
            $table->boolean('is_ganda')->default(false);    // TIDAK PERNAH dikirim ke penilai
            $table->string('grup_klaim', 40)->nullable();   // pengikat pasangan penilaian ganda

            $table->foreignId('penilai_id')->nullable()->constrained('users')->nullOnDelete();
            $table->unsignedInteger('urutan')->default(0);  // urutan acak per penilai
            $table->string('status_antrian', 10)->default('belum'); // belum | sedang | selesai | ragu
            $table->timestamp('mulai_pada')->nullable();
            $table->timestamp('selesai_pada')->nullable();
            $table->unsignedInteger('durasi_detik')->nullable();
            $table->timestamps();

            // Satu penilai tidak boleh memegang klaim yang sama dua kali.
            $table->unique(['batch_id', 'feature_id', 'jenis', 'penilai_id'], 'penugasan_unik_per_penilai');
            $table->index(['penilai_id', 'status_antrian', 'urutan'], 'penugasan_antrian_idx');
            $table->index(['batch_id', 'jenis']);
            $table->index('grup_klaim');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('penugasan_penilaian');
    }
};

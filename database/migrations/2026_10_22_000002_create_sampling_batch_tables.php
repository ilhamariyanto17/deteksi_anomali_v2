<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * sampling_batch — satu baris = satu konfigurasi sampel yang disimpan admin
 * (langkah 2 tiap modul). `seed` disimpan supaya sampel dapat direproduksi.
 * `dibuat_pada` pada spesifikasi = kolom created_at.
 *
 * sampling_batch_log — jejak perubahan batch (spesifikasi bagian 2: "Perubahan
 * batch tercatat di log").
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('sampling_batch', function (Blueprint $table) {
            $table->string('id', 30)->primary();
            $table->string('metode', 10);                       // kantah | lapangan
            $table->unsignedBigInteger('seed');
            $table->jsonb('target');                            // {"shift":100,"overlap_gap":100,...}
            $table->decimal('proporsi_kontrol', 4, 3)->nullable(); // Kantah, mis. 0.100
            $table->unsignedSmallInteger('jumlah_kontrol')->nullable(); // Lapangan, mis. 10
            $table->decimal('proporsi_ganda', 4, 3)->nullable();   // Kantah, mis. 0.150
            $table->boolean('impor_ragu_kantah')->default(false);  // Lapangan, opsional
            $table->string('klaster', 20)->nullable();             // Lapangan: "desa"
            $table->jsonb('strata')->nullable();                   // ["kantah","jenis"]
            $table->string('status', 15)->default('aktif');        // aktif | arsip
            $table->foreignId('dibuat_oleh')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();

            $table->index(['metode', 'status']);
        });

        Schema::create('sampling_batch_log', function (Blueprint $table) {
            $table->id();
            $table->string('batch_id', 30);
            $table->foreign('batch_id')->references('id')->on('sampling_batch')->cascadeOnDelete();
            $table->foreignId('user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('aksi', 30);                         // dibuat | diarsipkan | dibagi_ulang | ...
            $table->jsonb('payload')->nullable();
            $table->timestamp('created_at')->useCurrent();

            $table->index('batch_id');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('sampling_batch_log');
        Schema::dropIfExists('sampling_batch');
    }
};

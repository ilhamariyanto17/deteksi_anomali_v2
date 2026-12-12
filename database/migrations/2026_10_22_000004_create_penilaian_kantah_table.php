<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Hasil penilaian ahli Kantah — satu baris per penugasan (unik). Menyimpan
 * salinan batch/feature/jenis/penilai supaya query rekap tidak perlu join.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('penilaian_kantah', function (Blueprint $table) {
            $table->id();
            $table->foreignId('penugasan_id')->unique()->constrained('penugasan_penilaian')->cascadeOnDelete();
            $table->string('batch_id', 30);
            $table->foreign('batch_id')->references('id')->on('sampling_batch')->cascadeOnDelete();
            $table->string('feature_id', 120);
            $table->string('jenis', 30);
            $table->foreignId('penilai_id')->nullable()->constrained('users')->nullOnDelete();

            $table->string('keputusan', 20); // terkonfirmasi | bukan | ragu_dokumen | ragu_lapangan
            $table->string('penyebab', 40)->nullable();
            $table->unsignedTinyInteger('keyakinan')->nullable(); // 1-3
            $table->text('komentar')->nullable();
            $table->unsignedInteger('durasi_detik')->nullable();
            $table->boolean('ditandai_cepat')->default(false);    // durasi < 5 detik, ditinjau koordinator
            $table->timestamp('dimulai_pada')->nullable();
            $table->timestamp('disimpan_pada')->nullable();
            $table->timestamps();

            $table->index(['batch_id', 'jenis', 'keputusan']);
            $table->index(['feature_id', 'jenis']);
        });

        if (DB::getDriverName() === 'pgsql') {
            DB::statement("ALTER TABLE penilaian_kantah ADD CONSTRAINT penilaian_kantah_keputusan_chk CHECK (keputusan IN ('terkonfirmasi','bukan','ragu_dokumen','ragu_lapangan'))");
            DB::statement('ALTER TABLE penilaian_kantah ADD CONSTRAINT penilaian_kantah_keyakinan_chk CHECK (keyakinan IS NULL OR keyakinan BETWEEN 1 AND 3)');
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('penilaian_kantah');
    }
};

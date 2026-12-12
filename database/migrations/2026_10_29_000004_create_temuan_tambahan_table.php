<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Temuan tambahan penilai (spesifikasi v0.5, A.5 dan C.1). Tidak memuat skor model dan TIDAK dipakai dalam
 * tingkat konfirmasi, Wilson CI, maupun kappa. jenis_anomali/keputusan/status_usulan berupa varchar yang divalidasi
 * di aplikasi (menghindari enum database). klaim_asal_id menyimpan kode klaim (mis. K-1000).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('temuan_tambahan', function (Blueprint $t) {
            $t->string('id', 20)->primary();
            $t->string('nib', 30)->index();
            $t->double('lat');
            $t->double('lon');
            $t->string('jenis_anomali', 30);
            $t->string('keputusan', 20);
            $t->smallInteger('keyakinan');
            $t->text('komentar')->nullable();
            $t->unsignedBigInteger('penilai_id')->index();
            $t->string('klaim_asal_id', 20)->index();
            $t->string('batch_id', 40)->nullable()->index();
            $t->unsignedBigInteger('kantah_id')->nullable()->index();
            $t->string('sumber', 10)->default('manual');
            $t->boolean('sudah_terdeteksi')->default(false);
            $t->string('status_usulan', 12)->default('draft')->index(); // draft, diusulkan, disetujui, ditolak
            $t->json('keputusan_usulan')->nullable();                    // {oleh, pada, catatan}
            $t->string('titik_lapangan_id', 20)->nullable();
            $t->timestamps();
        });

        if (DB::getDriverName() === 'pgsql') {
            DB::statement('ALTER TABLE temuan_tambahan ADD COLUMN geom geometry(Point, 4326)');
            DB::statement('CREATE INDEX temuan_tambahan_geom_gist ON temuan_tambahan USING GIST (geom)');
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('temuan_tambahan');
    }
};

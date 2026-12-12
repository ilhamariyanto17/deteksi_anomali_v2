<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Survei Lapangan (modifikasi): hanya jenis Shift dan Di Luar ADM + bidang
 * kontrol. `titik_lapangan` = item antrian survei; `penilaian_lapangan` = hasil
 * konfirmasi surveyor.
 *
 * - Bidang kontrol disimpan dengan `jenis_tampil` samaran (shift / luar_adm);
 *   statusnya hanya terlihat di titik_lapangan.sumber = 'kontrol'.
 * - lat/lon disimpan sebagai angka biasa (dipakai API & KML); kolom PostGIS
 *   `geom` ditambahkan hanya di PostgreSQL untuk query spasial.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('titik_lapangan', function (Blueprint $table) {
            $table->string('id', 20)->primary();            // mis. T-001
            $table->string('batch_id', 30);
            $table->foreign('batch_id')->references('id')->on('sampling_batch')->cascadeOnDelete();

            $table->string('feature_id', 120)->nullable();
            $table->unsignedBigInteger('dataset_id')->nullable();
            $table->foreignId('kantah_id')->nullable()->constrained('kantah')->nullOnDelete();
            $table->string('nib', 100)->nullable();
            $table->string('desa', 254)->nullable();        // dasar klaster perjalanan
            $table->string('kecamatan', 254)->nullable();
            $table->decimal('lat', 10, 7);
            $table->decimal('lon', 10, 7);

            $table->string('sumber', 15);                   // acak | kontrol | impor_kantah
            $table->string('jenis_tampil', 10);             // shift | luar_adm (kontrol: jenis samaran)
            $table->foreignId('surveyor_id')->nullable()->constrained('users')->nullOnDelete();
            $table->unsignedInteger('urutan')->default(0);
            $table->string('status_antrian', 10)->default('belum'); // belum | sedang | selesai | ragu
            $table->timestamp('mulai_pada')->nullable();
            $table->timestamps();

            $table->index(['surveyor_id', 'status_antrian', 'urutan'], 'titik_antrian_idx');
            $table->index(['batch_id', 'jenis_tampil']);
            $table->index('desa');
        });

        Schema::create('penilaian_lapangan', function (Blueprint $table) {
            $table->id();
            $table->string('titik_id', 20)->unique();
            $table->foreign('titik_id')->references('id')->on('titik_lapangan')->cascadeOnDelete();
            $table->string('batch_id', 30);
            $table->foreign('batch_id')->references('id')->on('sampling_batch')->cascadeOnDelete();
            $table->foreignId('surveyor_id')->nullable()->constrained('users')->nullOnDelete();

            $table->string('jenis', 10);                    // shift | luar_adm (kontrol: jenis samaran)
            $table->string('feature_id', 120)->nullable();  // null untuk kontrol
            $table->string('status', 15);                   // terkonfirmasi | bukan | tidak_pasti

            // Posisi (GNSS, TM-3)
            $table->jsonb('titik_batas')->nullable();       // [{nama,x,y,solusi}]
            $table->string('akurasi', 10)->nullable();      // fix | float | single
            $table->decimal('pdop', 4, 1)->nullable();

            // Shift
            $table->string('batas_fisik', 40)->nullable();
            $table->decimal('dx_m', 8, 2)->nullable();
            $table->decimal('dy_m', 8, 2)->nullable();

            // Di Luar ADM
            $table->string('letak_adm', 12)->nullable();    // di_dalam | desa_lain | melintasi
            $table->string('desa_lapangan', 100)->nullable();
            $table->boolean('dikonfirmasi_aparat')->nullable();

            $table->string('penyebab', 40)->nullable();
            $table->jsonb('foto')->nullable();
            $table->text('catatan')->nullable();
            $table->unsignedInteger('durasi_detik')->nullable();
            $table->timestamp('dimulai_pada')->nullable();
            $table->timestamp('disimpan_pada')->nullable();
            $table->timestamps();

            $table->index(['batch_id', 'jenis', 'status']);
        });

        if (DB::getDriverName() === 'pgsql') {
            DB::statement('CREATE EXTENSION IF NOT EXISTS postgis');
            DB::statement('ALTER TABLE titik_lapangan ADD COLUMN geom geometry(Point, 4326) NULL');
            DB::statement('CREATE INDEX titik_lapangan_geom_gist ON titik_lapangan USING GIST (geom)');
            DB::statement('ALTER TABLE penilaian_lapangan ADD COLUMN geom_ukur geometry(Polygon, 4326) NULL');
            DB::statement("ALTER TABLE penilaian_lapangan ADD CONSTRAINT penilaian_lapangan_status_chk CHECK (status IN ('terkonfirmasi','bukan','tidak_pasti'))");
        }
    }

    public function down(): void
    {
        if (DB::getDriverName() === 'pgsql') {
            DB::statement('DROP INDEX IF EXISTS titik_lapangan_geom_gist');
        }
        Schema::dropIfExists('penilaian_lapangan');
        Schema::dropIfExists('titik_lapangan');
    }
};

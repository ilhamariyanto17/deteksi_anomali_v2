<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Batas desa/kelurahan untuk layer Batas Administrasi (spesifikasi v0.5, A.6; GET /api/batas-administrasi).
 * Sumber data resmi belum ditentukan di spesifikasi: tabel ini diisi dari berkas GeoJSON poligon desa/kelurahan
 * lewat `php artisan batas-administrasi:impor <berkas.geojson>`. Kolom geom hanya dibuat di PostgreSQL/PostGIS.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('batas_administrasi', function (Blueprint $t) {
            $t->id();
            $t->string('kode', 30)->nullable()->index();
            $t->string('nama', 80)->index();
            $t->string('kecamatan', 80)->nullable();
            $t->string('sumber', 80)->nullable();
            $t->timestamps();
        });

        if (DB::getDriverName() === 'pgsql') {
            DB::statement('ALTER TABLE batas_administrasi ADD COLUMN geom geometry(MultiPolygon, 4326)');
            DB::statement('CREATE INDEX batas_administrasi_geom_gist ON batas_administrasi USING GIST (geom)');
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('batas_administrasi');
    }
};

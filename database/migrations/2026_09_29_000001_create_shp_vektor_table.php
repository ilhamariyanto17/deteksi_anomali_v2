<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Data pendukung VEKTOR (LINE / PolyLine) hasil impor SHP disimpan di tabel
 * TERPISAH: shp_vektor. Bidang tanah (polygon) tetap di shp_features /
 * shp_features_validasi, titik (point) di shp_titik.
 *
 * Kepemilikan kantah TIDAK disimpan di sini — sama seperti shp_features dan
 * shp_titik, kantah ditentukan lewat dataset_id -> shp_datasets.kantah_id,
 * jadi seluruh aturan isolasi per kantah yang sudah ada berlaku juga.
 *
 * Kolom SHP: ID_BLOK, ID, VIP_ID. Yang TIDAK BOLEH SAMA adalah VIP_ID
 * (unik per project + jalur checker/validator — lihat unique index di bawah).
 * Kolom `id_fitur` = kolom ID di file (bukan primary key tabel).
 */
return new class extends Migration
{
    public function up(): void
    {
        DB::statement('CREATE EXTENSION IF NOT EXISTS postgis');

        Schema::create('shp_vektor', function (Blueprint $table) {
            $table->id();
            $table->foreignId('dataset_id')->constrained('shp_datasets')->cascadeOnDelete();
            $table->foreignId('upload_id')->constrained('shp_uploads')->cascadeOnDelete();
            // Mengikuti jalur yang sama dengan bidang tanah & titik: checker atau validator.
            $table->string('tipe_data', 20)->default('checker');

            $table->string('vip_id', 100);                  // VIP_ID (wajib, unik)
            $table->string('id_blok', 100)->nullable();     // ID_BLOK
            $table->string('id_fitur', 100)->nullable();    // ID
            $table->jsonb('atribut_lain')->nullable();      // kolom DBF di luar yang dikenal di atas

            $table->timestamps();

            $table->unique(['dataset_id', 'tipe_data', 'vip_id']);
            $table->index(['dataset_id', 'tipe_data', 'id_blok']);
        });

        DB::statement('ALTER TABLE shp_vektor ADD COLUMN geom geometry(MultiLineString, 4326) NULL');
        DB::statement('CREATE INDEX IF NOT EXISTS shp_vektor_geom_gist ON shp_vektor USING GIST (geom)');
    }

    public function down(): void
    {
        DB::statement('DROP INDEX IF EXISTS shp_vektor_geom_gist');
        Schema::dropIfExists('shp_vektor');
    }
};
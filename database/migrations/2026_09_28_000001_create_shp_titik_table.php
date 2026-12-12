<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Data pendukung bertipe POINT (mis. titik overlap/gap antar persil) disimpan
 * di tabel TERPISAH dari bidang tanah (polygon) di shp_features /
 * shp_features_validasi.
 *
 * Kepemilikan kantah TIDAK disimpan di sini — sama seperti shp_features,
 * kantah ditentukan lewat dataset_id -> shp_datasets.kantah_id, sehingga
 * seluruh aturan isolasi per kantah yang sudah ada berlaku juga untuk titik.
 *
 * Kolom id_persil_1 / id_persil_2 sengaja hanya berupa teks (BUKAN relasi ke
 * shp_features): nilainya di file sumber tidak sama dengan NIB maupun ID
 * bidang. Kalau perlu tahu bidang mana yang terkena suatu titik, gunakan
 * relasi spasial (ST_DWithin/ST_Intersects) saat query.
 *
 * Sekaligus menandai setiap baris shp_uploads dengan `jenis_geometri`
 * ('polygon' | 'point') — baris lama otomatis 'polygon' lewat default.
 */
return new class extends Migration
{
    public function up(): void
    {
        DB::statement('CREATE EXTENSION IF NOT EXISTS postgis');

        Schema::table('shp_uploads', function (Blueprint $table) {
            $table->string('jenis_geometri', 20)->default('polygon')->after('tipe_data');
        });

        Schema::create('shp_titik', function (Blueprint $table) {
            $table->id();
            $table->foreignId('dataset_id')->constrained('shp_datasets')->cascadeOnDelete();
            $table->foreignId('upload_id')->constrained('shp_uploads')->cascadeOnDelete();
            // Mengikuti jalur yang sama dengan bidang tanah: checker atau validator.
            $table->string('tipe_data', 20)->default('checker');

            $table->string('anomali_id', 100);          // ANOMALI_ID
            $table->string('id_blok', 100)->nullable(); // ID_BLOK
            $table->string('id_persil_1', 100)->nullable(); // ID_PERSIL_  (nama DBF terpotong 10 karakter)
            $table->string('id_persil_2', 100)->nullable(); // ID_PERSIL_1
            $table->string('jenis', 30)->nullable();    // JENIS: overlap / gap
            $table->decimal('luas', 14, 2)->nullable(); // LUAS
            $table->string('perbaikan', 255)->nullable(); // PERBAIKAN
            $table->decimal('lat', 10, 7)->nullable();
            $table->decimal('lng', 10, 7)->nullable();
            $table->jsonb('atribut_lain')->nullable();  // kolom DBF di luar yang dikenal di atas

            $table->timestamps();

            $table->unique(['dataset_id', 'tipe_data', 'anomali_id']);
            $table->index(['dataset_id', 'tipe_data', 'jenis']);
        });

        DB::statement('ALTER TABLE shp_titik ADD COLUMN geom geometry(Point, 4326) NULL');
        DB::statement('CREATE INDEX IF NOT EXISTS shp_titik_geom_gist ON shp_titik USING GIST (geom)');
    }

    public function down(): void
    {
        DB::statement('DROP INDEX IF EXISTS shp_titik_geom_gist');
        Schema::dropIfExists('shp_titik');

        Schema::table('shp_uploads', function (Blueprint $table) {
            $table->dropColumn('jenis_geometri');
        });
    }
};
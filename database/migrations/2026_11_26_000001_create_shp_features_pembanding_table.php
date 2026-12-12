<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Tabel SEMENTARA untuk menu "Perbandingan Data Lama": menampung bidang dari
 * SHP data lama yang diunggah user hanya untuk dibandingkan dengan data
 * project (shp_features, jalur checker).
 *
 * Skema kolom disalin LANGSUNG dari shp_features lewat CREATE TABLE ... LIKE,
 * bukan ditulis ulang, supaya selalu sama persis dengan versi terkini
 * (termasuk kolom shp_id, flag anomali_*, geom PostGIS) dan jalur baca+insert
 * ShpImportService bisa dipakai ulang apa adanya.
 *
 * Perbedaan dari shp_features:
 *  - TANPA foreign key & TANPA primary key lama: `id` (varchar) hanya unik di
 *    dalam satu file, jadi dua token boleh memuat ID yang sama. PK diganti
 *    `row_id` (bigserial).
 *  - `dataset_id` = project yang dibandingkan (tanpa FK ke shp_datasets),
 *    `upload_id` boleh NULL (tidak ada baris shp_uploads untuk data sementara).
 *  - Kolom baru: `token` (satu sesi unggah), `kantah_id` (isolasi),
 *    `kedaluwarsa_pada` (dasar pembersihan otomatis).
 *
 * Data di sini TIDAK pernah dihitung ke Beranda/ringkasan, dan dihapus otomatis
 * saat kedaluwarsa (php artisan pembanding:bersihkan).
 */
return new class extends Migration
{
    public function up(): void
    {
        DB::statement('CREATE TABLE shp_features_pembanding (LIKE shp_features INCLUDING DEFAULTS)');

        DB::statement('ALTER TABLE shp_features_pembanding ADD COLUMN row_id BIGSERIAL PRIMARY KEY');
        DB::statement('ALTER TABLE shp_features_pembanding ADD COLUMN token VARCHAR(40) NOT NULL');
        DB::statement('ALTER TABLE shp_features_pembanding ADD COLUMN kantah_id BIGINT NULL');
        DB::statement('ALTER TABLE shp_features_pembanding ADD COLUMN kedaluwarsa_pada TIMESTAMP NOT NULL');
        DB::statement('ALTER TABLE shp_features_pembanding ALTER COLUMN upload_id DROP NOT NULL');

        DB::statement('CREATE INDEX shp_features_pembanding_token_idx ON shp_features_pembanding (token)');
        DB::statement('CREATE INDEX shp_features_pembanding_token_nib_idx ON shp_features_pembanding (token, nib)');
        DB::statement('CREATE INDEX shp_features_pembanding_kedaluwarsa_idx ON shp_features_pembanding (kedaluwarsa_pada)');
        DB::statement('CREATE INDEX shp_features_pembanding_geom_gist ON shp_features_pembanding USING GIST (geom)');
    }

    public function down(): void
    {
        Schema::dropIfExists('shp_features_pembanding');
    }
};

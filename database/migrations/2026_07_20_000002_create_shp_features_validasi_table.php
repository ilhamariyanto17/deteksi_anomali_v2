<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Tabel KEMBAR dari `shp_features`, khusus untuk data yang diimpor oleh user
 * ber-`type` "validator" — SENGAJA disimpan TERPISAH (bukan digabung dalam
 * satu tabel dengan flag kolom), supaya data checker & validator untuk
 * project yang sama tidak pernah tercampur/saling menimpa.
 *
 * Skema kolomnya SAMA PERSIS dengan `shp_features` versi TERKINI (hasil akhir
 * dari kelima migrasi 2024_01_01_000013 s/d 2026_07_17_090000 — bukan hanya
 * migrasi pembuatan awal), termasuk kolom PostGIS `geom` & 7 kolom boolean
 * `anomali_*`, supaya:
 *  - ShpImportService bisa memakai jalur baca+insert yang SAMA PERSIS untuk
 *    kedua tabel (cukup ganti nama Model target, lihat parameter $tipeData).
 *  - ShpFeatureValidasi bisa meng-extend ShpFeature apa adanya (constants
 *    LABEL_JENIS_ANOMALI/KOLOM_JENIS_ANOMALI, accessor, relasi) tanpa
 *    duplikasi kode, cukup override nama tabelnya saja.
 *
 * `dataset_id`/`upload_id` TETAP menunjuk ke `shp_datasets`/`shp_uploads` yang
 * SAMA (project & riwayat upload tidak digandakan) — supaya project tetap
 * satu daftar yang sama dan tetap terlihat oleh kantah pemilik project
 * tersebut, terlepas dari fitur-nya tersimpan di tabel yang mana.
 *
 * CATATAN: layer GeoServer (WMS/WFS) saat ini baru dikonfigurasi untuk
 * `shp_features` (lihat config/geoserver.php) — data di tabel ini BELUM ikut
 * tampil di peta sampai ada layer GeoServer kedua yang menunjuk ke tabel ini
 * (tindak lanjut terpisah, belum dikerjakan di migrasi ini).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('shp_features_validasi', function (Blueprint $table) {
            $table->id();

            $table->foreignId('dataset_id')->constrained('shp_datasets')->cascadeOnDelete();
            $table->foreignId('upload_id')->constrained('shp_uploads')->cascadeOnDelete();

            $table->string('kode_wilayah', 254)->nullable();
            $table->string('kecamatan', 254)->nullable();
            $table->string('kelurahan', 254)->nullable();
            $table->string('tipe_hak', 254)->nullable();
            $table->string('tipe_produk', 254)->nullable();
            $table->decimal('tahun', 15, 4)->nullable();
            $table->string('nib', 254)->nullable();

            $table->decimal('luas_tertulis', 15, 2)->nullable();
            $table->decimal('luas_peta', 15, 2)->nullable();
            $table->string('luas_su', 50)->nullable();

            $table->decimal('sumber_geom', 15, 4)->nullable();
            $table->string('alat_ukur', 254)->nullable();
            $table->string('penggunaan', 254)->nullable();
            $table->string('metode_ukur', 254)->nullable();

            $table->string('overlap_ga', 254)->nullable();
            $table->string('batas_adm', 254)->nullable();
            $table->string('lu_tdk_wajib', 50)->nullable();
            $table->string('non_bidang', 30)->nullable();
            $table->string('bid_tdk_tepat', 30)->nullable();
            $table->string('potong_tahun', 254)->nullable();
            $table->string('keterangan', 20)->nullable();

            $table->decimal('center_lat', 12, 8)->nullable();
            $table->decimal('center_lng', 12, 8)->nullable();
            $table->unsignedInteger('jumlah_vertex')->default(0);

            $table->decimal('selisih_luas', 15, 2)->nullable();
            $table->decimal('selisih_persen', 10, 2)->nullable();
            $table->enum('status_anomali', ['sehat', 'anomali'])->default('sehat');
            $table->enum('tingkat_keparahan', ['tinggi', 'sedang', 'rendah', 'tidak_ada'])->default('tidak_ada');
            $table->json('jenis_anomali')->nullable();

            // Kolom boolean per jenis anomali (lihat ShpFeature::KOLOM_JENIS_ANOMALI) —
            // sama seperti shp_features, supaya CQL_FILTER/filter Eloquent yang sama
            // tetap bisa dipakai begitu tabel ini juga dipublikasikan lewat GeoServer.
            $table->boolean('anomali_overlap_gap')->default(false)->index();
            $table->boolean('anomali_non_bidang')->default(false)->index();
            $table->boolean('anomali_luar_adm')->default(false)->index();
            $table->boolean('anomali_bidang_tdk_tepat')->default(false)->index();
            $table->boolean('anomali_luas_tdk_sesuai_su')->default(false)->index();
            $table->boolean('anomali_bentuk_tdk_seragam')->default(false)->index();
            $table->boolean('anomali_luas_tdk_wajar')->default(false)->index();

            $table->timestamps();

            $table->index(['dataset_id', 'status_anomali', 'tingkat_keparahan']);
            $table->index('nib');
        });

        // Kolom geometry PostGIS + spatial index — sama seperti shp_features,
        // tidak bisa lewat Blueprint biasa (lihat migrasi
        // convert_shp_features_geometry_to_postgis untuk penjelasan lengkap).
        DB::statement('CREATE EXTENSION IF NOT EXISTS postgis');
        DB::statement('ALTER TABLE shp_features_validasi ADD COLUMN geom geometry(MultiPolygon, 4326) NULL');
        DB::statement('CREATE INDEX shp_features_validasi_geom_gist ON shp_features_validasi USING GIST (geom)');
    }

    public function down(): void
    {
        Schema::dropIfExists('shp_features_validasi');
    }
};

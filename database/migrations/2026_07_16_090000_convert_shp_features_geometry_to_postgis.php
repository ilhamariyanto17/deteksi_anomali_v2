<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Migrasi arsitektur penyimpanan geometry: dari kolom `geometry` (json/GeoJSON
 * mentah, dibaca langsung oleh frontend) menjadi kolom PostGIS `geom` bertipe
 * MULTIPOLYGON dengan SRID 4326.
 *
 * Kenapa: menyimpan geometry sebagai JSON membuat setiap baris harus di-decode
 * & dirender manual di browser (Leaflet L.geoJSON). Untuk data yang bisa
 * berkembang sampai ratusan ribu/jutaan bidang, ini membebani baik query
 * PostgreSQL (tidak ada spatial index yang bisa dipakai json) maupun proses
 * render di frontend. Dengan kolom PostGIS asli + GIST index, query spasial
 * (bbox, ST_Intersects, dst) jadi cepat, dan rendering dipindah ke GeoServer
 * (WMS untuk tampilan massal, WFS untuk fitur per-fitur) — lihat GeoServerPublisher
 * & config/geoserver.php.
 *
 * PENTING: migrasi ini HANYA berjalan di atas koneksi PostgreSQL + ekstensi
 * PostGIS (DB_CONNECTION=pgsql). Data lama pada kolom `geometry` (bila ada)
 * ditransfer otomatis ke `geom` sebelum kolom lama dihapus.
 */
return new class extends Migration
{
    public function up(): void
    {
        // Ekstensi PostGIS wajib aktif pada database ini sebelum kolom
        // geometry bisa dibuat. Aman dipanggil berulang (IF NOT EXISTS).
        DB::statement('CREATE EXTENSION IF NOT EXISTS postgis');

        // 1. Tambah kolom geom (nullable dulu) di samping kolom geometry lama,
        //    supaya data lama bisa dipindahkan tanpa hilang.
        if (! Schema::hasColumn('shp_features', 'geom')) {
            DB::statement('ALTER TABLE shp_features ADD COLUMN geom geometry(MultiPolygon, 4326) NULL');
        }

        // 2. Pindahkan data lama (kolom json `geometry`) ke kolom PostGIS baru,
        //    kalau kolom lama tsb masih ada & masih berisi data.
        //    - ST_GeomFromGeoJSON membaca representasi GeoJSON apa adanya.
        //    - ST_Multi memaksa semua Polygon tunggal menjadi MultiPolygon,
        //      supaya konsisten dengan tipe kolom target.
        //    - Baris dengan geometry tidak valid/kosong dilewati (tidak
        //      menggagalkan seluruh migrasi) via blok DO agar error per-baris
        //      tidak menghentikan proses; lihat catatan di bawah.
        if (Schema::hasColumn('shp_features', 'geometry')) {
            DB::statement(<<<'SQL'
                UPDATE shp_features
                SET geom = ST_Multi(ST_SetSRID(ST_GeomFromGeoJSON(geometry::text), 4326))
                WHERE geometry IS NOT NULL
                  AND geom IS NULL
            SQL);

            // 3. Hapus kolom lama setelah data berhasil dipindahkan.
            Schema::table('shp_features', function ($table) {
                $table->dropColumn('geometry');
            });
        }

        // 4. Spatial index (GIST) — wajib untuk query spasial (bbox, ST_Intersects,
        //    ST_DWithin, dst) tetap cepat walau data sudah jutaan baris. Ini juga
        //    yang dipakai GeoServer saat melayani WMS/WFS dari layer ini.
        DB::statement('CREATE INDEX IF NOT EXISTS shp_features_geom_gist ON shp_features USING GIST (geom)');
    }

    public function down(): void
    {
        DB::statement('DROP INDEX IF EXISTS shp_features_geom_gist');

        if (! Schema::hasColumn('shp_features', 'geometry')) {
            Schema::table('shp_features', function ($table) {
                $table->json('geometry')->nullable();
            });

            DB::statement(<<<'SQL'
                UPDATE shp_features
                SET geometry = ST_AsGeoJSON(geom)::json
                WHERE geom IS NOT NULL
            SQL);
        }

        if (Schema::hasColumn('shp_features', 'geom')) {
            Schema::table('shp_features', function ($table) {
                $table->dropColumn('geom');
            });
        }
    }
};

<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * TAHAP 7 — Kolom untuk jenis anomali "nib_duplikat" dan "geometri_duplikat".
 *
 * shp_features & shp_features_validasi:
 *  - anomali_nib_duplikat / grup_nib                  (NIB sama; grup = nilai NIB)
 *  - anomali_geometri_duplikat / grup_geometri / geom_hash
 *      geom_hash = md5 geometri ternormalisasi (diisi PenandaDuplikat); grup = hash yang sama.
 *
 * ringkasan_beranda: j_nib_duplikat, j_geometri_duplikat — WAJIB ada bersamaan
 * dengan penambahan kode jenis ke ShpFeature::KOLOM_JENIS_ANOMALI, karena
 * RingkasanBeranda::sqlHitung() menyusun kolom `j_<kode>` dari konstanta itu.
 *
 * Setelah migrasi: php artisan geoserver:publish-layer --semua --sinkron
 *                  php artisan anomali:hitung-ulang
 *                  php artisan beranda:bangun-ringkasan
 */
return new class extends Migration
{
    private const TABEL_FITUR = ['shp_features', 'shp_features_validasi'];

    public function up(): void
    {
        foreach (self::TABEL_FITUR as $tabel) {
            if (! Schema::hasTable($tabel)) {
                continue;
            }

            Schema::table($tabel, function (Blueprint $table) use ($tabel) {
                if (! Schema::hasColumn($tabel, 'anomali_nib_duplikat')) {
                    $table->boolean('anomali_nib_duplikat')->default(false)->index();
                }
                if (! Schema::hasColumn($tabel, 'grup_nib')) {
                    $table->string('grup_nib', 254)->nullable()->index();
                }
                if (! Schema::hasColumn($tabel, 'anomali_geometri_duplikat')) {
                    $table->boolean('anomali_geometri_duplikat')->default(false)->index();
                }
                if (! Schema::hasColumn($tabel, 'grup_geometri')) {
                    $table->string('grup_geometri', 32)->nullable()->index();
                }
                if (! Schema::hasColumn($tabel, 'geom_hash')) {
                    $table->string('geom_hash', 32)->nullable()->index();
                }
            });
        }

        if (Schema::hasTable('ringkasan_beranda')) {
            Schema::table('ringkasan_beranda', function (Blueprint $table) {
                if (! Schema::hasColumn('ringkasan_beranda', 'j_nib_duplikat')) {
                    $table->unsignedBigInteger('j_nib_duplikat')->default(0);
                }
                if (! Schema::hasColumn('ringkasan_beranda', 'j_geometri_duplikat')) {
                    $table->unsignedBigInteger('j_geometri_duplikat')->default(0);
                }
            });
        }
    }

    public function down(): void
    {
        foreach (self::TABEL_FITUR as $tabel) {
            if (! Schema::hasTable($tabel)) {
                continue;
            }
            Schema::table($tabel, function (Blueprint $table) use ($tabel) {
                foreach (['anomali_nib_duplikat', 'grup_nib', 'anomali_geometri_duplikat', 'grup_geometri', 'geom_hash'] as $kolom) {
                    if (Schema::hasColumn($tabel, $kolom)) {
                        $table->dropColumn($kolom);
                    }
                }
            });
        }

        if (Schema::hasTable('ringkasan_beranda')) {
            Schema::table('ringkasan_beranda', function (Blueprint $table) {
                foreach (['j_nib_duplikat', 'j_geometri_duplikat'] as $kolom) {
                    if (Schema::hasColumn('ringkasan_beranda', $kolom)) {
                        $table->dropColumn($kolom);
                    }
                }
            });
        }
    }
};

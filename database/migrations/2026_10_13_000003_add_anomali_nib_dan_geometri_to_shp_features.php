<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Tiga jenis anomali baru untuk dropdown "Daftar Bidang":
 *   - nib_duplikat       NIB sama muncul >1 kali dalam satu dataset
 *   - geometri_duplikat  bentuk geometri identik muncul >1 kali dalam satu dataset
 *   - geometri_invalid   geometri tidak valid menurut PostGIS (ST_IsValid = false)
 *
 * Pola sama dengan `anomali_id_duplikat`: satu kolom boolean per jenis (supaya
 * bisa dipakai CQL_FILTER GeoServer & filter tabel), ditambahkan ke
 * shp_features (checker) dan shp_features_validasi (validator). Tabel
 * ringkasan_beranda TIDAK disentuh (Beranda tidak berubah).
 *
 * Setelah migrasi:  php artisan anomali:hitung-ulang  (menandai data yang sudah ada)
 */
return new class extends Migration
{
    private const TABEL = ['shp_features', 'shp_features_validasi'];

    private const KOLOM_FLAG = [
        'anomali_nib_duplikat',
        'anomali_geometri_duplikat',
        'anomali_geometri_invalid',
    ];

    public function up(): void
    {
        foreach (self::TABEL as $tabel) {
            if (! Schema::hasTable($tabel)) {
                continue;
            }

            Schema::table($tabel, function (Blueprint $table) use ($tabel) {
                foreach (self::KOLOM_FLAG as $kolom) {
                    if (! Schema::hasColumn($tabel, $kolom)) {
                        $table->boolean($kolom)->default(false)->index();
                    }
                }
            });
        }
    }

    public function down(): void
    {
        foreach (self::TABEL as $tabel) {
            if (! Schema::hasTable($tabel)) {
                continue;
            }

            Schema::table($tabel, function (Blueprint $table) use ($tabel) {
                foreach (self::KOLOM_FLAG as $kolom) {
                    if (Schema::hasColumn($tabel, $kolom)) {
                        $table->dropColumn($kolom);
                    }
                }
            });
        }
    }
};

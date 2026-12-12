<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * - Kolom atribut SHP POTONGTAHU diganti nama menjadi LUASSERAGA, sehingga
 *   kolom tabel `potong_tahun` di-rename menjadi `luas_seragam` (data lama
 *   dipertahankan, hanya nama kolomnya yang berubah).
 * - Kolom baru `acc_foto` (dari atribut SHP ACC_FOTO) ditambahkan.
 *
 * Berlaku untuk kedua tabel: shp_features (checker) dan
 * shp_features_validasi (validator). Migrasi lama sengaja tidak diedit.
 */
return new class extends Migration
{
    private const TABEL = ['shp_features', 'shp_features_validasi'];

    public function up(): void
    {
        foreach (self::TABEL as $tabel) {
            if (! Schema::hasTable($tabel)) {
                continue;
            }

            if (Schema::hasColumn($tabel, 'potong_tahun') && ! Schema::hasColumn($tabel, 'luas_seragam')) {
                Schema::table($tabel, function (Blueprint $t) {
                    $t->renameColumn('potong_tahun', 'luas_seragam');
                });
            }

            if (! Schema::hasColumn($tabel, 'acc_foto')) {
                Schema::table($tabel, function (Blueprint $t) {
                    $t->string('acc_foto', 254)->nullable();
                });
            }
        }
    }

    public function down(): void
    {
        foreach (self::TABEL as $tabel) {
            if (! Schema::hasTable($tabel)) {
                continue;
            }

            if (Schema::hasColumn($tabel, 'acc_foto')) {
                Schema::table($tabel, function (Blueprint $t) {
                    $t->dropColumn('acc_foto');
                });
            }

            if (Schema::hasColumn($tabel, 'luas_seragam') && ! Schema::hasColumn($tabel, 'potong_tahun')) {
                Schema::table($tabel, function (Blueprint $t) {
                    $t->renameColumn('luas_seragam', 'potong_tahun');
                });
            }
        }
    }
};
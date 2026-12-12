<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Kolom SHP format baru: OVERLAP (YA/TIDAK), GAP (YA/TIDAK/NULL), OTHER (teks:
 * polygon-inside-hole, polygon with hole, sliver). Nullable semua: data lama
 * (format OVERLAPGAP) tidak mengisinya.
 */
return new class extends Migration
{
    private const TABEL = ['shp_features', 'shp_features_validasi', 'shp_persil_cleansing', 'shp_features_pembanding'];

    public function up(): void
    {
        foreach (self::TABEL as $tabel) {
            if (Schema::hasTable($tabel) && ! Schema::hasColumn($tabel, 'overlap')) {
                Schema::table($tabel, function (Blueprint $t) {
                    $t->boolean('overlap')->nullable();
                    $t->boolean('gap')->nullable();
                    $t->string('other', 254)->nullable();
                });
            }
        }
    }

    public function down(): void
    {
        foreach (self::TABEL as $tabel) {
            if (Schema::hasTable($tabel) && Schema::hasColumn($tabel, 'overlap')) {
                Schema::table($tabel, fn (Blueprint $t) => $t->dropColumn(['overlap', 'gap', 'other']));
            }
        }
    }
};

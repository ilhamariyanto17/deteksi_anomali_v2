<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Kolom ringkasan "Overlap-gap lainnya" = bidang dengan token sliver / polygon with hole /
 * polygon inside hole di kolom `keterangan` (lihat ShpFeature::POLA_TOKEN_OVERLAP_GAP_LAINNYA),
 * dipisah manual / otomatis. Overlap murni & gap murni tetap di og_overlap_* / og_gap_*.
 *
 * Isi angkanya dengan:
 *   php artisan beranda:bangun-ringkasan
 */
return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('ringkasan_beranda')) {
            return;
        }

        foreach (['og_lain_total', 'og_lain_manual', 'og_lain_otomatis'] as $kolom) {
            if (! Schema::hasColumn('ringkasan_beranda', $kolom)) {
                Schema::table('ringkasan_beranda', function (Blueprint $table) use ($kolom) {
                    $table->unsignedBigInteger($kolom)->default(0);
                });
            }
        }
    }

    public function down(): void
    {
        foreach (['og_lain_total', 'og_lain_manual', 'og_lain_otomatis'] as $kolom) {
            if (Schema::hasColumn('ringkasan_beranda', $kolom)) {
                Schema::table('ringkasan_beranda', function (Blueprint $table) use ($kolom) {
                    $table->dropColumn($kolom);
                });
            }
        }
    }
};

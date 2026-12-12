<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * TAHAP 4 — Kolom hitungan jenis anomali baru "id_duplikat" di tabel ringkasan
 * Beranda.
 *
 * WAJIB dijalankan BERSAMAAN dengan penambahan 'id_duplikat' ke
 * ShpFeature::KOLOM_JENIS_ANOMALI: RingkasanBeranda::sqlHitung() menyusun
 * kolom `j_<kode>` langsung dari konstanta itu, jadi tanpa kolom ini INSERT
 * ringkasan gagal (dan Beranda tidak diperbarui setelah impor).
 *
 * Setelah migrasi, isi angkanya dengan:  php artisan beranda:bangun-ringkasan
 */
return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('ringkasan_beranda') && ! Schema::hasColumn('ringkasan_beranda', 'j_id_duplikat')) {
            Schema::table('ringkasan_beranda', function (Blueprint $table) {
                $table->unsignedBigInteger('j_id_duplikat')->default(0)->after('j_luas_tdk_wajar');
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasColumn('ringkasan_beranda', 'j_id_duplikat')) {
            Schema::table('ringkasan_beranda', function (Blueprint $table) {
                $table->dropColumn('j_id_duplikat');
            });
        }
    }
};

<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Kolom jumlah GRUP duplikat (persil / NIB / geometri kembar yang terdampak) di tabel ringkasan
 * Beranda, untuk bagian "Data Duplikat" di bawah daftar 7 kategori anomali dashboard.
 *
 * Satu grup = satu ID / NIB / bentuk geometri yang muncul lebih dari sekali. Jumlah BARIS duplikat
 * sudah ada di j_id_duplikat / j_nib_duplikat / j_geometri_duplikat.
 *
 * Setelah migrasi, isi angkanya dengan:  php artisan beranda:bangun-ringkasan
 */
return new class extends Migration
{
    private const KOLOM = ['dup_id_grup', 'dup_nib_grup', 'dup_geometri_grup'];

    public function up(): void
    {
        if (! Schema::hasTable('ringkasan_beranda')) {
            return;
        }

        Schema::table('ringkasan_beranda', function (Blueprint $table) {
            foreach (self::KOLOM as $kolom) {
                if (! Schema::hasColumn('ringkasan_beranda', $kolom)) {
                    $table->unsignedBigInteger($kolom)->default(0);
                }
            }
        });
    }

    public function down(): void
    {
        if (! Schema::hasTable('ringkasan_beranda')) {
            return;
        }

        Schema::table('ringkasan_beranda', function (Blueprint $table) {
            foreach (self::KOLOM as $kolom) {
                if (Schema::hasColumn('ringkasan_beranda', $kolom)) {
                    $table->dropColumn($kolom);
                }
            }
        });
    }
};

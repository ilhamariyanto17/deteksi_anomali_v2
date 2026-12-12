<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Kolom `anomali_tampil` di ringkasan_beranda = jumlah bidang berstatus 'anomali'
 * yang punya MINIMAL SATU dari 7 jenis anomali yang ditampilkan di dashboard
 * (jenis duplikat ID/NIB/geometri sengaja tidak ditampilkan, lihat
 * ShpFeature::JENIS_DUPLIKAT). Dipakai untuk merekonsiliasi "Total Anomali"
 * dengan jumlah per jenis di kartu Distribusi Kategori Anomali.
 *
 * NULLABLE tanpa default: NULL = belum dihitung. Isi dengan:
 *   php artisan beranda:bangun-ringkasan
 */
return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('ringkasan_beranda') && ! Schema::hasColumn('ringkasan_beranda', 'anomali_tampil')) {
            Schema::table('ringkasan_beranda', function (Blueprint $table) {
                $table->unsignedBigInteger('anomali_tampil')->nullable();
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasColumn('ringkasan_beranda', 'anomali_tampil')) {
            Schema::table('ringkasan_beranda', function (Blueprint $table) {
                $table->dropColumn('anomali_tampil');
            });
        }
    }
};

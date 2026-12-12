<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Pilihan checker × Kantah pada konfigurasi sampel Penilaian Kantah:
 * {"overlap_gap": [12, 15], "non_bidang": [12]} = jenis anomali → kantah_id yang ikut disampel.
 * NULL = semua Kantah (perilaku lama), sehingga batch lama tetap valid dan seed tetap dapat direproduksi.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('sampling_batch', function (Blueprint $table) {
            $table->json('pilihan')->nullable()->after('target');
        });
    }

    public function down(): void
    {
        Schema::table('sampling_batch', function (Blueprint $table) {
            $table->dropColumn('pilihan');
        });
    }
};

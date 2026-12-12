<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Hasil pencocokan bidang antara data lama (shp_features_pembanding, per token)
 * dan data project (shp_features, per dataset_id) untuk menu "Perbandingan Data
 * Lama". Satu baris = satu pasangan (atau bidang yang tidak punya pasangan).
 *
 * Disimpan (bukan dihitung ulang tiap permintaan) supaya ringkasan, daftar, dan
 * filter peta cepat. Ikut dihapus otomatis saat kedaluwarsa (pembanding:bersihkan).
 *
 * status: tetap | berubah (sudah berpasangan) | hilang (hanya di data lama) |
 *         baru (hanya di data project).
 * Kolom l_* = flag 7 jenis anomali di data lama, b_* = di data project.
 */
return new class extends Migration
{
    private const JENIS = [
        'overlap_gap', 'non_bidang', 'luar_adm', 'bidang_tdk_tepat',
        'luas_tdk_sesuai_su', 'bentuk_tdk_seragam', 'luas_tdk_wajar',
    ];

    public function up(): void
    {
        Schema::create('pembanding_hasil', function (Blueprint $table) {
            $table->id();
            $table->string('token', 40);
            $table->unsignedBigInteger('kantah_id')->nullable();
            $table->unsignedBigInteger('dataset_id');
            $table->timestamp('kedaluwarsa_pada');

            $table->unsignedBigInteger('lid')->nullable();   // shp_features_pembanding.row_id
            $table->string('bid', 80)->nullable();            // shp_features.id
            $table->string('via', 10)->nullable();            // nib | geometri
            $table->double('iou')->nullable();
            $table->string('status', 10);

            $table->string('nib_lama', 254)->nullable();
            $table->string('nib_baru', 254)->nullable();
            $table->string('sa_lama', 10)->nullable();        // status_anomali lama
            $table->string('sa_baru', 10)->nullable();        // status_anomali baru

            foreach (self::JENIS as $kode) {
                $table->boolean('l_'.$kode)->default(false);
                $table->boolean('b_'.$kode)->default(false);
            }

            $table->index(['token', 'status']);
            $table->index('kedaluwarsa_pada');
            $table->index(['token', 'lid']);
            $table->index(['token', 'bid']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('pembanding_hasil');
    }
};

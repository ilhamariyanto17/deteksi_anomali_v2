<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Batch sampling per Kantah: kantah_id NULL = batch global (dibuat admin, semua Kantah);
 * kantah_id terisi = batch milik satu Kantah (dibuat validator Kantah itu).
 * Batch aktif dihitung per (metode, kantah_id), sehingga validator satu Kantah tidak
 * mengarsipkan atau menimpa batch Kantah lain.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('sampling_batch', function (Blueprint $table) {
            $table->unsignedBigInteger('kantah_id')->nullable()->after('metode');
            $table->index(['metode', 'status', 'kantah_id'], 'sampling_batch_aktif_idx');
        });
    }

    public function down(): void
    {
        Schema::table('sampling_batch', function (Blueprint $table) {
            $table->dropIndex('sampling_batch_aktif_idx');
            $table->dropColumn('kantah_id');
        });
    }
};

<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Seed pribadi: batch aktif dihitung per (metode, kantah_id, pemilik_id), bukan lagi hanya per (metode, kantah_id).
 *  - pemilik_id NULL  = batch bersama (batch global admin, atau batch Kantah lama yang dibagi ke semua validator Kantah);
 *  - pemilik_id terisi = seed pribadi seorang validator: antriannya hanya untuk dia dan tidak menggantikan seed
 *    validator lain, sehingga beberapa validator di Kantah yang sama dapat menjalankan seed-nya bersamaan.
 * Baris lama dibiarkan NULL (tetap berperilaku seperti sebelumnya).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('sampling_batch', function (Blueprint $table) {
            $table->unsignedBigInteger('pemilik_id')->nullable()->after('kantah_id');
            $table->foreign('pemilik_id')->references('id')->on('users')->nullOnDelete();
            $table->index(['metode', 'status', 'kantah_id', 'pemilik_id'], 'sampling_batch_pemilik_idx');
        });
    }

    public function down(): void
    {
        Schema::table('sampling_batch', function (Blueprint $table) {
            $table->dropIndex('sampling_batch_pemilik_idx');
            $table->dropForeign(['pemilik_id']);
            $table->dropColumn('pemilik_id');
        });
    }
};

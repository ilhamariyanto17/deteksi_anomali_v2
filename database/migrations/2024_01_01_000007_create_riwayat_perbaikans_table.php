<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('riwayat_perbaikans', function (Blueprint $table) {
            $table->id();
            $table->foreignId('bidang_tanah_id')->constrained()->cascadeOnDelete();
            $table->string('versi');
            $table->decimal('luas_awal', 12, 2)->nullable();
            $table->decimal('luas_baru', 12, 2)->nullable();
            $table->decimal('selisih', 12, 2)->nullable();
            $table->decimal('selisih_persen', 6, 2)->nullable();
            $table->unsignedInteger('jumlah_vertex')->nullable();
            $table->json('geometry')->nullable();
            $table->string('dibuat_oleh')->nullable();
            $table->text('keterangan')->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('riwayat_perbaikans');
    }
};

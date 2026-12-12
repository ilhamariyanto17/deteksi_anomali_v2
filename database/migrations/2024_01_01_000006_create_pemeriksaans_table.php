<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('pemeriksaans', function (Blueprint $table) {
            $table->id();
            $table->foreignId('bidang_tanah_id')->constrained()->cascadeOnDelete();
            $table->enum('keputusan_operator', ['valid_tidak_anomali', 'anomali', 'perlu_survey_lapangan', 'bukan_kewenangan_bpn'])->nullable();
            $table->text('catatan')->nullable();
            $table->string('diperiksa_oleh')->nullable();
            $table->timestamp('tanggal_pemeriksaan')->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('pemeriksaans');
    }
};

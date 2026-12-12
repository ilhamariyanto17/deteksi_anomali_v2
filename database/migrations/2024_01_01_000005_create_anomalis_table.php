<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('anomalis', function (Blueprint $table) {
            $table->id();
            $table->foreignId('bidang_tanah_id')->constrained()->cascadeOnDelete();
            $table->foreignId('jenis_anomali_id')->constrained()->cascadeOnDelete();
            $table->enum('tingkat_keparahan', ['tinggi', 'sedang', 'rendah'])->default('sedang');
            $table->decimal('luas_overlap', 12, 2)->nullable();
            $table->text('catatan_deteksi_ai')->nullable();
            $table->text('rekomendasi')->nullable();
            $table->enum('status', ['detected', 'verified', 'assigned', 'corrected', 'approved'])->default('detected');
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('anomalis');
    }
};

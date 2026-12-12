<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('jenis_anomalis', function (Blueprint $table) {
            $table->id();
            $table->string('nama');
            $table->string('kode')->unique();
            $table->text('deskripsi')->nullable();
            $table->string('warna', 10)->default('#E53935');
            $table->unsignedTinyInteger('bobot')->default(3); // 1-5 prioritas
            $table->unsignedInteger('jumlah')->default(0);
            $table->decimal('persentase', 5, 2)->default(0);
            $table->boolean('aktif')->default(true);
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('jenis_anomalis');
    }
};

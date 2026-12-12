<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('kecamatans', function (Blueprint $table) {
            $table->id();
            $table->string('nama');
            $table->string('kabupaten')->default('Kab. Sleman');
            $table->unsignedInteger('total_bidang')->default(0);
            $table->unsignedInteger('total_anomali')->default(0);
            $table->decimal('skor_prioritas', 5, 1)->default(0);
            $table->enum('trend', ['up', 'down', 'flat'])->default('flat');
            $table->decimal('progres_persen', 5, 1)->default(0);
            $table->decimal('center_lat', 10, 6)->nullable();
            $table->decimal('center_lng', 10, 6)->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('kecamatans');
    }
};

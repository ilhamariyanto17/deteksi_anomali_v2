<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('trend_anomali_bulanans', function (Blueprint $table) {
            $table->id();
            $table->string('bulan');
            $table->unsignedSmallInteger('tahun');
            $table->unsignedInteger('jumlah');
            $table->unsignedTinyInteger('urutan');
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('trend_anomali_bulanans');
    }
};

<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('kantor_bpns', function (Blueprint $table) {
            $table->id();
            $table->foreignId('provinsi_id')->constrained('provinsis')->cascadeOnDelete();
            $table->string('nama'); // Kantor Pertanahan Kab/Kota ...
            $table->string('kabupaten_kota');
            $table->string('tipe')->default('Kabupaten/Kota'); // atau "Kantor Wilayah"
            $table->decimal('lat', 10, 6);
            $table->decimal('lng', 10, 6);
            $table->unsignedInteger('total_bidang')->default(0);
            $table->unsignedInteger('total_anomali')->default(0);
            $table->decimal('persentase_anomali', 5, 2)->default(0);
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('kantor_bpns');
    }
};

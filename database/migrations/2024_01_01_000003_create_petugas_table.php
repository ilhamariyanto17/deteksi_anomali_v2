<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('petugas', function (Blueprint $table) {
            $table->id();
            $table->string('nama');
            $table->string('jabatan')->default('Operator');
            $table->string('kantor')->default('Kantor Pertanahan Kab. Sleman');
            $table->unsignedInteger('tugas')->default(0);
            $table->unsignedInteger('selesai')->default(0);
            $table->unsignedInteger('dalam_proses')->default(0);
            $table->unsignedInteger('belum_dikerjakan')->default(0);
            $table->decimal('produktivitas', 5, 1)->default(0);
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('petugas');
    }
};

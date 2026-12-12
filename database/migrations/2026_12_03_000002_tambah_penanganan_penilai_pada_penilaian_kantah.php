<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Klasifikasi penanganan yang dipilih penilai bila berbeda dari usulan sistem (saringan "Diubah penilai"). */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('penilaian_kantah', function (Blueprint $table) {
            $table->string('penanganan_penilai', 20)->nullable()->after('komentar');
        });
    }

    public function down(): void
    {
        Schema::table('penilaian_kantah', function (Blueprint $table) {
            $table->dropColumn('penanganan_penilai');
        });
    }
};

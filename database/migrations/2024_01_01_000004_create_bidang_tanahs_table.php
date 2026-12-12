<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('bidang_tanahs', function (Blueprint $table) {
            $table->id();
            $table->string('nib')->unique(); // Nomor Identifikasi Bidang
            $table->string('desa_kelurahan');
            $table->foreignId('kecamatan_id')->constrained()->cascadeOnDelete();
            $table->decimal('luas_su', 12, 2)->nullable();       // luas Surat Ukur
            $table->decimal('luas_geometri', 12, 2)->nullable(); // luas hasil pengukuran/geometri
            $table->decimal('selisih_luas', 12, 2)->nullable();
            $table->decimal('selisih_persen', 6, 2)->nullable();
            $table->string('jenis_hak')->default('Hak Milik');
            $table->string('no_hak')->nullable();
            $table->string('pemilik');
            $table->enum('status_anomali', ['sehat', 'anomali'])->default('sehat');
            $table->enum('tingkat_keparahan', ['tinggi', 'sedang', 'rendah', 'tidak_ada'])->default('tidak_ada');
            $table->enum('status_pemeriksaan', ['sudah_diperiksa', 'belum_diperiksa'])->default('belum_diperiksa');
            $table->enum('status_progres', ['detected', 'verified', 'assigned', 'corrected', 'approved'])->nullable();
            $table->decimal('center_lat', 10, 6);
            $table->decimal('center_lng', 10, 6);
            $table->json('geometry')->nullable();     // GeoJSON polygon hasil ukur/geometri
            $table->json('geometry_su')->nullable();  // GeoJSON polygon surat ukur (untuk overlay)
            $table->unsignedInteger('jumlah_vertex')->default(4);
            $table->string('diperiksa_oleh')->nullable();
            $table->date('tgl_update')->nullable();
            $table->timestamps();

            $table->index(['status_anomali', 'tingkat_keparahan']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('bidang_tanahs');
    }
};

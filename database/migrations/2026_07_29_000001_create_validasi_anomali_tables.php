<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Sesi validasi (satu baris per kali user menekan "Jalankan Analisis")
        Schema::create('validasi_sessions', function (Blueprint $table) {
            $table->id();
            $table->string('nama_wilayah')->nullable();
            $table->enum('metode', ['shapefile', 'lapangan']);
            $table->enum('mode_analisis', ['full', 'sampling'])->nullable(); // hanya relevan utk metode=shapefile
            $table->decimal('confidence_level', 3, 2)->default(0.95);
            $table->decimal('margin_of_error', 3, 2)->default(0.05);
            $table->string('plugin_file_path')->nullable();
            $table->string('manual_file_path')->nullable();
            $table->string('survey_file_path')->nullable(); // utk metode=lapangan
            $table->enum('status', ['pending', 'processing', 'done', 'failed'])->default('pending');
            $table->text('error_message')->nullable();
            $table->foreignId('user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
        });

        // Desain strata (hanya terisi kalau mode_analisis = sampling)
        Schema::create('validasi_strata', function (Blueprint $table) {
            $table->id();
            $table->foreignId('validasi_session_id')->constrained('validasi_sessions')->cascadeOnDelete();
            $table->string('nama_strata'); // match_anomali | plugin_only | manual_only | sehat_keduanya
            $table->unsignedInteger('populasi_n');
            $table->unsignedInteger('sampel_n');
            $table->timestamps();
        });

        // Hasil metrik (tingkat 1 dan tingkat 2, disimpan sebagai JSON agar fleksibel)
        Schema::create('validasi_metrics', function (Blueprint $table) {
            $table->id();
            $table->foreignId('validasi_session_id')->constrained('validasi_sessions')->cascadeOnDelete();
            $table->json('tingkat_1');            // confusion matrix + metrik tingkat 1
            $table->json('tingkat_2')->nullable(); // 7x confusion matrix per jenis (khusus metode=shapefile)
            $table->json('jaccard_tp')->nullable();
            $table->json('per_jenis_lapangan')->nullable(); // khusus metode=lapangan
            $table->string('detail_csv_path')->nullable(); // hasil export_detail_csv, disalin ke storage Laravel
            $table->timestamps();
        });

        // Titik uji lapangan (dipakai utk metode=lapangan, generate dari hasil sampling shapefile)
        Schema::create('validasi_sample_points', function (Blueprint $table) {
            $table->id();
            $table->foreignId('validasi_session_id')->nullable()->constrained('validasi_sessions')->nullOnDelete();
            $table->string('nib')->nullable();
            $table->string('strata_asal')->nullable();
            $table->json('jenis_anomali_diklaim'); // array jenis yg diklaim plugin utk titik ini
            $table->enum('status_survei', ['belum_disurvei', 'sudah_disurvei'])->default('belum_disurvei');
            $table->json('geometry')->nullable(); // GeoJSON geometry, utk ditampilkan di peta
            $table->timestamps();
        });

        // Hasil konfirmasi lapangan per titik
        Schema::create('validasi_field_survey_results', function (Blueprint $table) {
            $table->id();
            $table->foreignId('sample_point_id')->constrained('validasi_sample_points')->cascadeOnDelete();
            $table->string('jenis_anomali_dikonfirmasi');
            $table->enum('status_lapangan', ['sesuai', 'tidak_sesuai']);
            $table->string('surveyor')->nullable();
            $table->text('catatan')->nullable();
            $table->string('foto_path')->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('validasi_field_survey_results');
        Schema::dropIfExists('validasi_sample_points');
        Schema::dropIfExists('validasi_metrics');
        Schema::dropIfExists('validasi_strata');
        Schema::dropIfExists('validasi_sessions');
    }
};

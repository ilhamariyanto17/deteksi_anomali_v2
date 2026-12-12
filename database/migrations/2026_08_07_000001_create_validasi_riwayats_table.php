<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Riwayat menu "Validator" (perbandingan Project A/checker vs Project
 * B/validator, lihat ValidatorController::analitik()) — SATU baris per kali
 * perbandingan dua project berhasil dihitung (ringkasan + confusion matrix
 * dari service Python). Sebelumnya tombol "Riwayat Validasi" di UI
 * (Validator.jsx) tidak tersambung ke apa pun; setelah migrasi ini setiap
 * hasil analitik yang berhasil dihitung akan direkap ke sini otomatis oleh
 * ValidatorController::analitik(), supaya riwayat bisa ditampilkan lagi
 * lewat GET /validator/riwayat.
 *
 * `kantah_id` DISALIN (bukan cuma dari relasi dataset) supaya riwayat tetap
 * bisa diisolasi per kantah & tetap tampil walau salah satu project sudah
 * dihapus di kemudian hari — sama seperti pola snapshot kode/nama project
 * di bawah (kode_a/nama_a/kode_b/nama_b) yang sengaja tidak murni
 * mengandalkan relasi FK.
 *
 * `overall_accuracy`, `total_kasus`, `total_benar`, `total_salah` DISALIN
 * sebagai kolom sendiri (bukan cuma di dalam JSON `analitik`) supaya
 * BerandaController::akurasiValidasi() (kartu "Overall Accuracy" di
 * beranda) bisa membaca angka akurasi validasi TERBARU milik kantah
 * bersangkutan tanpa perlu parse JSON tiap request.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('validasi_riwayats', function (Blueprint $table) {
            $table->id();

            $table->foreignId('kantah_id')->nullable()->constrained('kantah')->nullOnDelete();
            $table->foreignId('user_id')->nullable()->constrained('users')->nullOnDelete();

            $table->foreignId('dataset_a_id')->nullable()->constrained('shp_datasets')->nullOnDelete();
            $table->foreignId('dataset_b_id')->nullable()->constrained('shp_datasets')->nullOnDelete();

            // Snapshot kode/nama/wilayah project SAAT perbandingan dijalankan —
            // supaya riwayat tetap terbaca walau nama project berganti atau
            // project-nya sendiri sudah dihapus.
            $table->string('kode_a')->nullable();
            $table->string('nama_a')->nullable();
            $table->string('wilayah_a')->nullable();
            $table->string('kode_b')->nullable();
            $table->string('nama_b')->nullable();
            $table->string('wilayah_b')->nullable();

            $table->decimal('ambang_geometri', 3, 2)->default(0.50);

            // Ringkasan pencocokan (tumpang_tindih/unik_a/unik_b/sehat_keduanya/
            // terlewat_plugin/persentase_kesesuaian, lihat
            // ValidatorController::bangunPerbandingan()) & hasil confusion
            // matrix lengkap (keseluruhan + per_jenis, dari Python) — disimpan
            // apa adanya sebagai JSON supaya detail riwayat (GET
            // /validator/riwayat/{id}) bisa menampilkan ulang tanpa hitung ulang.
            $table->json('ringkasan')->nullable();
            $table->json('analitik')->nullable();

            // Angka ringkas (disalin dari analitik.keseluruhan) untuk dipakai
            // LANGSUNG oleh kartu "Overall Accuracy" di beranda tanpa parse JSON.
            $table->decimal('overall_accuracy', 6, 2)->nullable();
            $table->decimal('persentase_kesesuaian', 6, 2)->nullable();
            $table->unsignedInteger('total_kasus')->nullable();
            $table->unsignedInteger('total_benar')->nullable();
            $table->unsignedInteger('total_salah')->nullable();

            $table->timestamps();

            $table->index(['kantah_id', 'created_at']);
            $table->index(['dataset_a_id', 'dataset_b_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('validasi_riwayats');
    }
};
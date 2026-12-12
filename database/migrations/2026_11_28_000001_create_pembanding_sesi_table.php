<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Riwayat "Perbandingan Data Lama": SHP data lama yang sudah diunggah TIDAK lagi
 * dihapus otomatis setelah 120 menit, supaya bisa dibuka lagi tanpa unggah ulang.
 *
 * - pembanding_sesi menyimpan metadata satu unggahan (nama file, project, pengunggah,
 *   jumlah bidang). Sebelumnya metadata ini hanya ada di Cache dan ikut hilang.
 * - Unggahan yang disimpan diberi kedaluwarsa_pada = 9999-12-31 (artinya "tidak
 *   pernah kedaluwarsa"), sehingga pembanding:bersihkan tidak menyentuhnya.
 *   Penghapusan hanya lewat tombol "Hapus" (DELETE /pembanding/{token}).
 * - Sesi yang masih aktif saat migrasi ini dijalankan ikut diselamatkan.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('pembanding_sesi', function (Blueprint $table) {
            $table->id();
            $table->string('token', 40)->unique();
            $table->unsignedBigInteger('user_id')->nullable()->index();
            $table->unsignedBigInteger('kantah_id')->nullable()->index();
            $table->unsignedBigInteger('dataset_id')->index();
            $table->string('nama_file')->nullable();
            $table->unsignedInteger('jumlah_fitur')->default(0);
            $table->unsignedInteger('jumlah_anomali')->default(0);
            $table->timestamp('diunggah_pada')->useCurrent();
            $table->timestamps();
        });

        // Selamatkan sesi yang masih aktif (belum kedaluwarsa).
        DB::statement(
            "INSERT INTO pembanding_sesi (token, kantah_id, dataset_id, jumlah_fitur, jumlah_anomali, diunggah_pada, created_at, updated_at)
             SELECT token, MIN(kantah_id), MIN(dataset_id), COUNT(*),
                    COUNT(*) FILTER (WHERE status_anomali = 'anomali'),
                    MIN(kedaluwarsa_pada) - INTERVAL '120 minutes', NOW(), NOW()
             FROM shp_features_pembanding
             WHERE kedaluwarsa_pada > NOW()
             GROUP BY token"
        );
        DB::statement("UPDATE shp_features_pembanding SET kedaluwarsa_pada = '9999-12-31 23:59:59' WHERE kedaluwarsa_pada > NOW()");
        DB::statement("UPDATE pembanding_hasil SET kedaluwarsa_pada = '9999-12-31 23:59:59' WHERE kedaluwarsa_pada > NOW()");
    }

    public function down(): void
    {
        // Kembalikan ke perilaku lama: kedaluwarsa 120 menit dari sekarang.
        DB::statement("UPDATE shp_features_pembanding SET kedaluwarsa_pada = NOW() + INTERVAL '120 minutes' WHERE kedaluwarsa_pada >= '9999-01-01'");
        DB::statement("UPDATE pembanding_hasil SET kedaluwarsa_pada = NOW() + INTERVAL '120 minutes' WHERE kedaluwarsa_pada >= '9999-01-01'");

        Schema::dropIfExists('pembanding_sesi');
    }
};

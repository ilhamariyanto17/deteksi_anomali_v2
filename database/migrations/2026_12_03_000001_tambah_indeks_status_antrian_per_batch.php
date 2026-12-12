<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * Daftar seed & antrian menghitung item per batch dan per status. Tanpa indeks (batch_id, status_antrian)
 * hitungan itu memindai seluruh batch. Memakai IF NOT EXISTS agar aman dijalankan ulang (PostgreSQL).
 */
return new class extends Migration
{
    public function up(): void
    {
        DB::statement('CREATE INDEX IF NOT EXISTS penugasan_batch_status_idx ON penugasan_penilaian (batch_id, status_antrian)');
        DB::statement('CREATE INDEX IF NOT EXISTS titik_batch_status_idx ON titik_lapangan (batch_id, status_antrian)');
    }

    public function down(): void
    {
        DB::statement('DROP INDEX IF EXISTS penugasan_batch_status_idx');
        DB::statement('DROP INDEX IF EXISTS titik_batch_status_idx');
    }
};

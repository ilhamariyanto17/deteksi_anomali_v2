<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Usulan titik lapangan (spesifikasi v0.5, A.5/B.1): sampling_batch.impor_usulan_kantah (hanya metode lapangan)
 * dan titik_lapangan.sumber = impor_usulan. Folder migrasi asli tidak tersedia saat ini dibuat: bila `sumber`
 * dibatasi enum/CHECK, batasan itu dilonggarkan agar nilai baru dapat disimpan.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('sampling_batch', function (Blueprint $t) {
            $t->boolean('impor_usulan_kantah')->default(false);
        });

        $driver = DB::getDriverName();
        if ($driver === 'pgsql') {
            $batas = DB::select("SELECT conname FROM pg_constraint WHERE conrelid = 'titik_lapangan'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) ILIKE '%sumber%'");
            foreach ($batas as $b) {
                DB::statement('ALTER TABLE titik_lapangan DROP CONSTRAINT "'.str_replace('"', '""', $b->conname).'"');
            }
        } elseif ($driver === 'mysql' && Schema::getColumnType('titik_lapangan', 'sumber') === 'enum') {
            DB::statement("ALTER TABLE titik_lapangan MODIFY sumber VARCHAR(20) NOT NULL DEFAULT 'acak'");
        }
    }

    public function down(): void
    {
        Schema::table('sampling_batch', function (Blueprint $t) {
            $t->dropColumn('impor_usulan_kantah');
        });
    }
};

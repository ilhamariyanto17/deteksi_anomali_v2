<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Seed/Job tersimpan (spesifikasi v0.5, A.7): sampling_batch mendapat nama, asal_id (batch yang diduplikasi),
 * dan status baru `tersimpan` + `draft` (selain `aktif` dan `arsip`).
 * Folder migrasi asli tidak tersedia saat ini dibuat: bila kolom `status` dibatasi enum/CHECK, batasan itu dilonggarkan.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('sampling_batch', function (Blueprint $t) {
            $t->string('nama', 80)->nullable();
            $t->string('asal_id', 40)->nullable()->index(); // batch asal duplikasi (integritas dijaga di aplikasi)
        });

        $driver = DB::getDriverName();
        if ($driver === 'pgsql') {
            $batas = DB::select("SELECT conname FROM pg_constraint WHERE conrelid = 'sampling_batch'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) ILIKE '%status%'");
            foreach ($batas as $b) {
                DB::statement('ALTER TABLE sampling_batch DROP CONSTRAINT "'.str_replace('"', '""', $b->conname).'"');
            }
        } elseif ($driver === 'mysql' && Schema::getColumnType('sampling_batch', 'status') === 'enum') {
            DB::statement("ALTER TABLE sampling_batch MODIFY status VARCHAR(20) NOT NULL DEFAULT 'aktif'");
        }
    }

    public function down(): void
    {
        Schema::table('sampling_batch', function (Blueprint $t) {
            $t->dropColumn(['nama', 'asal_id']);
        });
    }
};

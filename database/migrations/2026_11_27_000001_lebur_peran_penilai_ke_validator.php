<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * Peran "penilai" dihapus: semua validator adalah penilai.
 * Akun ber-peran penilai dijadikan type = 'validator' (bila type masih kosong/bukan validator)
 * dan kolom `peran`-nya dikosongkan. Hanya mengubah DATA; skema tidak disentuh.
 */
return new class extends Migration
{
    public function up(): void
    {
        DB::table('users')->where('peran', 'penilai')
            ->where(fn ($q) => $q->whereNull('type')->orWhere('type', '<>', 'validator'))
            ->where('role', '<>', 'admin')
            ->update(['type' => 'validator']);

        DB::table('users')->where('peran', 'penilai')->update(['peran' => null]);
    }

    public function down(): void
    {
        // Tidak dapat dipulihkan: asal peran penilai tidak disimpan.
    }
};

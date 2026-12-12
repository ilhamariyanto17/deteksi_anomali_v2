<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * Spesifikasi v0.5: hanya dua peran, penilai dan validator.
 *  - surveyor    -> penilai (petugas survei memakai peran penilai)
 *  - koordinator -> peran dikosongkan; akunnya menjadi validator (type = 'validator' bila type masih kosong)
 * Hanya mengubah DATA; skema kolom `peran` tidak disentuh.
 */
return new class extends Migration
{
    public function up(): void
    {
        DB::table('users')->where('peran', 'surveyor')->update(['peran' => 'penilai']);

        DB::table('users')->where('peran', 'koordinator')->whereNull('type')->update(['type' => 'validator']);
        DB::table('users')->where('peran', 'koordinator')->update(['peran' => null]);
    }

    public function down(): void
    {
        // Tidak dapat dipulihkan: asal peran (surveyor/koordinator) tidak disimpan.
    }
};

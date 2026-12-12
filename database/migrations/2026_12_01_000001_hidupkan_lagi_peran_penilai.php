<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * Tidak semua validator boleh menilai: peran 'penilai' (users.peran) dihidupkan lagi sebagai
 * penanda per akun validator (lihat App\Support\PeranPenilaian).
 *
 * Migrasi 2026_11_27_000001 sebelumnya mengosongkan peran semua penilai, dan asal peran itu tidak
 * disimpan. Supaya tidak ada validator yang mendadak kehilangan akses saat fitur ini dipasang,
 * migrasi ini memberi 'penilai' kepada semua validator non-admin yang perannya masih kosong.
 * SETELAH itu admin mencabut penanda dari validator yang tidak boleh menilai lewat
 * Manajemen Pengguna (kolom Peran / centang "Dapat menilai").
 *
 * Hanya mengubah DATA; skema tidak disentuh.
 */
return new class extends Migration
{
    public function up(): void
    {
        DB::table('users')
            ->where('type', 'validator')
            ->where('role', '<>', 'admin')
            ->whereNull('peran')
            ->update(['peran' => 'penilai']);
    }

    public function down(): void
    {
        // Tidak dapat dipulihkan: tidak diketahui akun mana yang sudah ber-peran penilai sebelumnya.
    }
};

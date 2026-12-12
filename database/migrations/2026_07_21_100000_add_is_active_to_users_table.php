<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Menambahkan kolom `is_active` pada users — dipakai oleh menu baru
 * "Manajemen Pengguna" (khusus admin) untuk menonaktifkan akun tanpa perlu
 * menghapusnya (mis. petugas cuti/pindah tugas). Default true supaya semua
 * akun yang sudah ada (termasuk hasil seeder) tetap aktif seperti sediakala.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->boolean('is_active')->default(true)->after('type');
        });
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->dropColumn('is_active');
        });
    }
};

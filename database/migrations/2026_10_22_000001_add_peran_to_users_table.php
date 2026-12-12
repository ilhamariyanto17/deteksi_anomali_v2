<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Modul Penilaian Ahli Kantah & Survei Lapangan (spesifikasi v0.4, bagian C.1)
 * membutuhkan peran yang tidak tercakup `role` (admin | kantah) maupun `type`
 * (admin | checker | validator):
 *
 *   penilai | surveyor | koordinator | admin
 *
 * Kolom `peran` SENGAJA dibuat baru dan nullable, bukan mengubah `role`/`type`,
 * supaya isolasi data per kantah dan menu yang sudah ada tidak berubah.
 * Akun tanpa `peran` tidak punya akses ke modul baru ini (kecuali role=admin,
 * yang selalu diloloskan — konsisten dengan EnsureUserType/EnsureAdmin).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->string('peran', 20)->nullable()->after('type')->index();
        });

        // Admin yang sudah ada otomatis berperan admin di modul baru.
        DB::table('users')->where('role', 'admin')->update(['peran' => 'admin']);
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->dropIndex(['peran']);
            $table->dropColumn('peran');
        });
    }
};

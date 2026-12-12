<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Menambahkan kolom `type` ke users — SENGAJA dipisah dari `role` yang sudah
 * ada, karena keduanya mengatur hal yang BEDA:
 *
 *  - `role`  (admin | kantah)            -> isolasi DATA per kantah (siapa
 *                                            boleh lihat project/bidang milik
 *                                            kantah mana). Dipakai luas di
 *                                            PetaController/BerandaController/
 *                                            ImporShpController, JANGAN diubah.
 *  - `type`  (admin | checker | validator) -> alur kerja / MENU apa yang
 *                                            tampil setelah login (rencana
 *                                            selanjutnya, belum dipakai untuk
 *                                            filter data apa pun di migrasi
 *                                            ini). Nilai `admin` di sini
 *                                            biasanya berpasangan dengan
 *                                            role=admin (user "Admin" pusat).
 *
 * Kolom dibuat nullable dulu supaya aman untuk baris user yang sudah ada
 * sebelum migrasi ini (di-backfill lewat KantahUserSeeder untuk akun demo:
 * admin/hasna/bumi + 2 user baru checker & validator).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->enum('type', ['admin', 'checker', 'validator'])->nullable()->after('role');
        });
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->dropColumn('type');
        });
    }
};

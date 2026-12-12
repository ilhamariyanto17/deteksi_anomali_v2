<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Tabel user internal dashboard (petugas/admin), TERPISAH dari data publik.
 * Autentikasi memakai Laravel Sanctum personal access token (Bearer token
 * di header Authorization), lihat migrasi personal_access_tokens & 
 * app/Http/Controllers/Api/AuthController.php.
 *
 * - role "admin"  : bisa melihat & mengelola SEMUA project/kategori dari
 *                   SEMUA kantah (kantah_id boleh null).
 * - role "kantah" : hanya bisa melihat & mengelola project/kategori milik
 *                   kantah_id miliknya sendiri (WAJIB diisi).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('users', function (Blueprint $table) {
            $table->id();
            $table->string('name');
            $table->string('username', 60)->unique();
            $table->string('email')->nullable()->unique();
            $table->string('password');
            $table->enum('role', ['admin', 'kantah'])->default('kantah');
            $table->foreignId('kantah_id')->nullable()->constrained('kantah')->nullOnDelete();
            $table->rememberToken();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('users');
    }
};

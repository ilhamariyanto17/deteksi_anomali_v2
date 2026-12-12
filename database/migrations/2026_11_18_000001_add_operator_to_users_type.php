<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Menambahkan nilai `operator` ke users.type (sebelumnya: admin | checker | validator).
 *
 * `operator` = user yang menjalankan modul PARADIGM-A (Gate 0, deteksi anomali,
 * grid akurasi foto) lewat menu PARADIGM-A. Seperti nilai type lainnya, ini hanya
 * mengatur MENU/alur kerja, bukan isolasi data (itu tetap `role` + `kantah_id`).
 *
 * Kolom `type` dibuat dengan $table->enum(), yang di PostgreSQL berupa varchar + CHECK
 * constraint. Constraint itu harus diganti supaya nilai baru bisa disimpan. Nama
 * constraint dicari dari katalog (bukan ditebak) supaya aman walau namanya berbeda.
 */
return new class extends Migration
{
    private const TYPE_LAMA = ['admin', 'checker', 'validator'];
    private const TYPE_BARU = ['admin', 'checker', 'validator', 'operator'];

    public function up(): void
    {
        $this->setDaftarType(self::TYPE_BARU);
    }

    public function down(): void
    {
        // Akun operator dikembalikan ke "tidak ditentukan" sebelum constraint diperketat.
        DB::table('users')->where('type', 'operator')->update(['type' => null]);

        $this->setDaftarType(self::TYPE_LAMA);
    }

    private function setDaftarType(array $nilai): void
    {
        $driver = DB::connection()->getDriverName();
        $daftar = implode(', ', array_map(fn (string $v) => "'" . $v . "'", $nilai));

        if ($driver === 'pgsql') {
            // Hapus semua CHECK constraint pada users yang menyebut kolom "type".
            $constraint = DB::select(
                "SELECT conname FROM pg_constraint
                 WHERE conrelid = 'users'::regclass
                   AND contype = 'c'
                   AND pg_get_constraintdef(oid) ~ '\\mtype\\M'"
            );
            foreach ($constraint as $row) {
                DB::statement('ALTER TABLE users DROP CONSTRAINT "' . $row->conname . '"');
            }

            DB::statement(
                'ALTER TABLE users ADD CONSTRAINT users_type_check CHECK ("type" IN (' . $daftar . '))'
            );

            return;
        }

        if (in_array($driver, ['mysql', 'mariadb'], true)) {
            DB::statement("ALTER TABLE users MODIFY `type` ENUM({$daftar}) NULL");

            return;
        }

        // SQLite (mis. untuk tes): enum diwujudkan sebagai varchar + CHECK yang tidak bisa
        // diubah langsung; ubah kolom menjadi string biasa.
        Schema::table('users', function (Blueprint $table) {
            $table->string('type', 20)->nullable()->change();
        });
    }
};

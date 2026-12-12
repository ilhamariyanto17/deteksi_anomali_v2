<?php

namespace Database\Seeders;

use App\Models\Kantah;
use App\Models\User;
use Illuminate\Database\Seeder;

/**
 * Akun DEMO untuk modul Penilaian Ahli Kantah & Survei Lapangan — semuanya validator
 * (setiap validator adalah penilai); minimal dua akun agar penilaian ganda (dua penilai
 * berbeda) bisa dicoba. Idempotent (updateOrCreate by username).
 *
 * Password demo di bawah HANYA untuk pengembangan; ganti/paksa reset di
 * produksi. Dijalankan setelah KantahUserSeeder (butuh kantah yang sudah ada).
 */
class PenilaianUserSeeder extends Seeder
{
    private const PASSWORD_DEMO = 'Penilaian#2026';

    public function run(): void
    {
        $kantah = Kantah::where('kode', 'cimahi')->first() ?? Kantah::first();

        $akun = [
            ['validator_demo', 'Validator Demo'],
            ['penilai_demo1', 'Validator Demo 1'],
            ['penilai_demo2', 'Validator Demo 2'],
            ['surveyor_demo', 'Validator Demo 3'],
        ];

        foreach ($akun as [$username, $nama]) {
            User::updateOrCreate(
                ['username' => $username],
                [
                    'name' => $nama,
                    'password' => self::PASSWORD_DEMO,
                    'role' => 'kantah',
                    'type' => 'validator',
                    'peran' => null,
                    'kantah_id' => $kantah?->id,
                    'is_active' => true,
                ]
            );
        }
    }
}

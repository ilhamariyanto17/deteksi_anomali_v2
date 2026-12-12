<?php

namespace Database\Seeders;

use App\Models\KabupatenKota;
use App\Models\Kantah;
use App\Models\User;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Hash;

/**
 * Seeder akun awal:
 *  - Admin  : role admin, tidak terikat kantah -> bisa lihat SEMUA project.
 *  - hasna  : role kantah, kantah "Padasuka"     -> cuma lihat project Padasuka.
 *  - bumi   : role kantah, kantah "Cimahi"       -> cuma lihat project Cimahi.
 *
 * `type` (admin | checker | validator): dimensi BARU, terpisah dari `role`
 * di atas (yang mengatur isolasi data per kantah) — dipakai nanti untuk
 * menentukan MENU apa yang tampil setelah login per jenis user. Untuk saat
 * ini hasna & bumi (yang sudah ada) dijadikan `checker`, ditambah 2 akun
 * demo baru (checker_baru & validator_baru) supaya ada contoh tiap type.
 * Kantah untuk 2 user baru DIPILIH SEMENTARA ke Cimahi — gampang diubah
 * lewat kolom kantah_id begitu ada halaman "Kelola Kantah/User" (opsi 1
 * yang sudah didiskusikan: admin pusat yang mengelola kantah & user).
 *
 * Password default DIBUAT SEMENTARA untuk demo — ganti / paksa reset di
 * lingkungan produksi. Login pakai `username` (BUKAN email), lihat
 * AuthController@login & POST /api/login.
 */
class KantahUserSeeder extends Seeder
{
    public function run(): void
    {
        // Wilayah kerja default (provinsi + kabupaten/kota) tiap kantah demo
        // — WAJIB diisi supaya kantah punya lat/lng (lihat migrasi
        // add_wilayah_default_to_kantah_table & PublikController::
        // sebaranKantah, yang mengambil titik kantah dari relasi ini). Tanpa
        // ini, marker "Peta Sebaran Kantah" di Beranda publik selalu kosong
        // walau datasets/anomali-nya sudah ada, karena tidak tahu mau
        // digambar di koordinat mana.
        // Kode 4-digit di bawah mengacu ke database/seeders/data/wilayah/
        // kabupaten_kota.csv (diisi oleh WilayahAdministratifSeeder, yang
        // WAJIB jalan sebelum seeder ini — lihat urutan di DatabaseSeeder).
        $kabSumedang = KabupatenKota::where('kode', '3211')->first(); // Kabupaten Sumedang
        $kabCimahi = KabupatenKota::where('kode', '3277')->first();   // Kota Cimahi

        $padasuka = Kantah::updateOrCreate(
            ['kode' => 'padasuka'],
            [
                'nama' => 'Kantor Pertanahan Padasuka',
                'wilayah' => 'Padasuka',
                'provinsi_id' => $kabSumedang?->provinsi_id,
                'kabupaten_kota_id' => $kabSumedang?->id,
            ]
        );

        $cimahi = Kantah::updateOrCreate(
            ['kode' => 'cimahi'],
            [
                'nama' => 'Kantor Pertanahan Kota Cimahi',
                'wilayah' => 'Kota Cimahi',
                'provinsi_id' => $kabCimahi?->provinsi_id,
                'kabupaten_kota_id' => $kabCimahi?->id,
            ]
        );

        User::updateOrCreate(
            ['username' => 'admin'],
            [
                'name' => 'Admin',
                'password' => Hash::make('admin123'),
                'role' => 'admin',
                'type' => 'admin',
                'kantah_id' => null,
            ]
        );

        User::updateOrCreate(
            ['username' => 'hasna'],
            [
                'name' => 'Hasna',
                'password' => Hash::make('hasna123'),
                'role' => 'kantah',
                'type' => 'checker',
                'kantah_id' => $padasuka->id,
            ]
        );

        User::updateOrCreate(
            ['username' => 'bumi'],
            [
                'name' => 'Bumi',
                'password' => Hash::make('bumi123'),
                'role' => 'kantah',
                'type' => 'checker',
                'kantah_id' => $cimahi->id,
            ]
        );

        // --- 2 akun baru: 1 checker, 1 validator (username/password ini cuma
        // placeholder demo, silakan disesuaikan namanya) — dicoba di Kantah
        // Cimahi dulu (jadi Cimahi sekarang punya checker: Bumi & checker_baru,
        // plus validator_baru) ---
        User::updateOrCreate(
            ['username' => 'checker_baru'],
            [
                'name' => 'Checker Baru',
                'password' => Hash::make('checker123'),
                'role' => 'kantah',
                'type' => 'checker',
                'kantah_id' => $cimahi->id,
            ]
        );

        User::updateOrCreate(
            ['username' => 'validator_baru'],
            [
                'name' => 'Validator Baru',
                'password' => Hash::make('validator123'),
                'role' => 'kantah',
                'type' => 'validator',
                'kantah_id' => $cimahi->id,
            ]
        );
    }
}
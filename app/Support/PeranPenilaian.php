<?php

namespace App\Support;

/**
 * Peran modul Penilaian Kantah / Survei Lapangan (users.peran), spesifikasi v0.5 bagian 2.
 *
 * Tidak ada lagi peran "penilai" yang terpisah: SEMUA validator (users.type = 'validator') adalah
 * penilai. Mereka menilai klaim Kantah (Bagian A), mengisi konfirmasi titik lapangan (Bagian B) pada
 * baris yang ditugaskan kepadanya, dan juga mengatur konfigurasi sampel/seed serta melihat hasil dan ekspor.
 *  - validator : dikenali lewat users.type = 'validator' (kolom users.peran dikosongkan).
 *  - admin     : superuser (role=admin), bukan peran penugasan.
 *
 * Nilai lama 'surveyor' dan 'koordinator' dihapus (migrasi 2026_10_29_000001), dan 'penilai' dilebur
 * ke validator (migrasi 2026_11_27_000001).
 */
final class PeranPenilaian
{
    public const ADMIN = 'admin';

    public const SEMUA = [self::ADMIN];
}

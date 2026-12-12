<?php

namespace App\Support;

use App\Models\User;

/**
 * Satu-satunya tempat yang menentukan DATA PARADIGM-A milik kantah mana yang boleh
 * dilihat/diproses seorang user.
 *
 * Tahap 1: operator memproses SEMUA kantah, jadi cakupannya selalu "semua" (null).
 *
 * Untuk membatasi per kantah nanti, ubah HANYA method cakupanKantah() di bawah menjadi:
 *
 *     return $user->isAdmin() ? null : $user->kantah_id;
 *
 * Nilai itu dikirim ke FastAPI lewat header X-Paradigma-Kantah-Scope pada setiap
 * permintaan (lihat headerIdentitas()), dan FastAPI memfilter proyek berdasarkan
 * kolom projects.kantah_id. UI tidak perlu diubah.
 */
final class ParadigmaAkses
{
    /** Penanda "semua kantah" pada header X-Paradigma-Kantah-Scope. */
    public const SEMUA_KANTAH = '*';

    /**
     * @return int|null  id kantah yang boleh diakses, atau null = semua kantah.
     */
    public static function cakupanKantah(User $user): ?int
    {
        return null;
    }

    /**
     * Header identitas yang ditempelkan Laravel pada setiap permintaan ke FastAPI.
     * Nilai teks di-URL-encode agar aman dikirim sebagai header (nama bisa ber-aksen).
     *
     * @return array<string, string>
     */
    public static function headerIdentitas(User $user): array
    {
        $kantah = self::cakupanKantah($user);

        return [
            'X-Paradigma-User-Id' => (string) $user->id,
            'X-Paradigma-User-Name' => rawurlencode((string) $user->name),
            'X-Paradigma-User-Type' => (string) ($user->isAdmin() ? 'admin' : ($user->type ?? '')),
            'X-Paradigma-Kantah-Scope' => $kantah === null ? self::SEMUA_KANTAH : (string) $kantah,
        ];
    }
}

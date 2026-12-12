<?php

namespace App\Http\Middleware;

use App\Support\PeranPenilaian;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Membatasi rute modul Penilaian Kantah / Survei Lapangan berdasarkan
 * `users.peran` (kini hanya admin).
 *
 * Cara pakai di routes: ->middleware('peran:admin')
 *
 * Seperti EnsureUserType dan EnsureAdmin, role=admin selalu diloloskan.
 * Nama peran yang salah ketik (tidak ada di PeranPenilaian::SEMUA) langsung
 * dilempar sebagai kesalahan konfigurasi agar ketahuan saat route diuji,
 * bukan diam-diam menolak semua orang.
 */
class EnsurePeran
{
    public function handle(Request $request, Closure $next, string ...$peran): Response
    {
        foreach ($peran as $p) {
            if (! in_array($p, PeranPenilaian::SEMUA, true)) {
                throw new \InvalidArgumentException("Peran tidak dikenal pada middleware peran: {$p}");
            }
        }

        $user = $request->user();

        if (! $user) {
            return response()->json(['message' => 'Unauthenticated.'], 401);
        }

        if (! $user->is_active) {
            return response()->json(['message' => 'Akun ini telah dinonaktifkan.'], 403);
        }

        if ($user->punyaPeran(...$peran)) {
            return $next($request);
        }

        return response()->json(['message' => 'Peran Anda tidak memiliki akses ke fitur ini.'], 403);
    }
}

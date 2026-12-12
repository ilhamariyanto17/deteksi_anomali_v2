<?php

namespace App\Http\Middleware;

use App\Support\PeranPenilaian;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Meloloskan admin, SEMUA user type=validator, atau user ber-peran tertentu
 * (users.peran). Dipakai untuk rute KERJA modul Penilaian Kantah / Survei
 * Lapangan: validator tidak perlu diberi peran khusus untuk menilai, sedangkan
 * akun ber-peran penilai tetap berfungsi walau `type`-nya bukan validator.
 *
 * Cara pakai (tanpa alias): ->middleware(EnsureValidatorAtauPeran::class . ':penilai')
 * Gabungkan dengan EnsureBukanPeran untuk menutup peran lawan.
 */
class EnsureValidatorAtauPeran
{
    public function handle(Request $request, Closure $next, string ...$peran): Response
    {
        foreach ($peran as $p) {
            if (! in_array($p, PeranPenilaian::SEMUA, true)) {
                throw new \InvalidArgumentException("Peran tidak dikenal pada middleware EnsureValidatorAtauPeran: {$p}");
            }
        }

        $user = $request->user();

        if (! $user) {
            return response()->json(['message' => 'Unauthenticated.'], 401);
        }

        if (! $user->is_active) {
            return response()->json(['message' => 'Akun ini telah dinonaktifkan.'], 403);
        }

        if ($user->isAdmin() || $user->isValidator() || in_array($user->peran, $peran, true)) {
            return $next($request);
        }

        return response()->json(['message' => 'Peran Anda tidak memiliki akses ke fitur ini.'], 403);
    }
}

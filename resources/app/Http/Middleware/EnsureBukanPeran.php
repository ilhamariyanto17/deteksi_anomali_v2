<?php

namespace App\Http\Middleware;

use App\Support\PeranPenilaian;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Kebalikan EnsurePeran: MENOLAK user dengan `peran` tertentu.
 *
 * Dipakai untuk menutup rute alat Validator lama (/api/validator/*, /api/validasi/*)
 * bagi penilai. Peran itu wajib "buta" (spesifikasi v0.5, bagian 2
 * dan A.3): mereka hanya boleh bekerja lewat endpoint antrian modul penilaian, yang
 * sudah membuang skor model, penanda kontrol/ganda, dan keputusan pengguna lain.
 * Rute Validator lama tidak punya penyaringan itu.
 *
 * role=admin selalu diloloskan (konsisten dengan EnsurePeran/EnsureUserType).
 *
 * Cara pakai di routes (tanpa alias, jadi tidak perlu mengubah bootstrap/app.php):
 *   ->middleware(\App\Http\Middleware\EnsureBukanPeran::class . ':penilai')
 */
class EnsureBukanPeran
{
    public function handle(Request $request, Closure $next, string ...$peran): Response
    {
        foreach ($peran as $p) {
            if (! in_array($p, PeranPenilaian::SEMUA, true)) {
                throw new \InvalidArgumentException("Peran tidak dikenal pada middleware EnsureBukanPeran: {$p}");
            }
        }

        $user = $request->user();

        if (! $user) {
            return response()->json(['message' => 'Unauthenticated.'], 401);
        }

        if (! $user->isAdmin() && in_array($user->peran, $peran, true)) {
            return response()->json([
                'message' => 'Peran Anda tidak memiliki akses ke fitur ini. Gunakan antrian penilaian/survei Anda.',
            ], 403);
        }

        return $next($request);
    }
}

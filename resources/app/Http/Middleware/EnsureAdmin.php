<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Membatasi rute khusus untuk user dengan `role` = admin (superuser data,
 * lihat catatan di migrasi users). DIPAKAI KHUSUS untuk modul Manajemen
 * Kantah & Manajemen Pengguna — dua modul ini mengelola data GLOBAL lintas
 * kantah (bukan cuma menu, tapi juga siapa boleh login & kantah mana yang
 * ada), jadi sengaja dicek lewat `role` (isAdmin()), BUKAN `type`, supaya
 * konsisten dengan isolasi data admin/kantah yang sudah ada di seluruh
 * aplikasi (lihat EnsureUserType untuk pembeda `type` yang mengatur menu).
 *
 * Cara pakai di routes: ->middleware('admin.only')
 */
class EnsureAdmin
{
    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();

        if (! $user) {
            return response()->json(['message' => 'Unauthenticated.'], 401);
        }

        if (! $user->isAdmin()) {
            return response()->json([
                'message' => 'Halaman ini khusus untuk Administrator.',
            ], 403);
        }

        return $next($request);
    }
}

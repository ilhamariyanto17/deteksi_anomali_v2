<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Membatasi akses rute berdasarkan `type` user (admin | checker | validator | operator).
 *
 * Dipakai untuk menu-menu yang hanya boleh diakses role/type tertentu, mis.
 * menu "Validator" yang hanya untuk type=validator ATAU role=admin.
 *
 * Cara pakai di routes: ->middleware('user.type:admin,validator')
 * Menu PARADIGM-A (operator): ->middleware('user.type:operator')
 *
 * Catatan: role=admin (isAdmin()) SELALU diloloskan otomatis, tidak peduli
 * apakah "admin" ada di daftar type yang diberikan, supaya admin selalu bisa
 * mengakses semua menu (superuser).
 */
class EnsureUserType
{
    public function handle(Request $request, Closure $next, string ...$types): Response
    {
        $user = $request->user();

        if (! $user) {
            return response()->json(['message' => 'Unauthenticated.'], 401);
        }

        if ($user->isAdmin() || in_array($user->type, $types, true)) {
            return $next($request);
        }

        return response()->json([
            'message' => 'Anda tidak memiliki akses ke menu ini.',
        ], 403);
    }
}

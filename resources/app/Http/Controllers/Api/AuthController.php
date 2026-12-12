<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\ValidationException;

/**
 * Autentikasi berbasis token (Laravel Sanctum personal access token).
 * Frontend menyimpan token dari /login lalu mengirimkannya lewat header
 * "Authorization: Bearer <token>" di setiap request berikutnya — TIDAK
 * memakai cookie/session, jadi tidak butuh CSRF/stateful domain.
 */
class AuthController extends Controller
{
    /** POST /api/login — body: { username, password } */
    public function login(Request $request): JsonResponse
    {
        $request->validate([
            'username' => ['required', 'string'],
            'password' => ['required', 'string'],
        ]);

        $user = User::where('username', $request->string('username'))->first();

        if (! $user || ! Hash::check($request->input('password'), $user->password)) {
            throw ValidationException::withMessages([
                'username' => ['Username atau password salah.'],
            ]);
        }

        // Akun yang dinonaktifkan lewat menu Manajemen Pengguna (admin) tidak
        // boleh login sama sekali, meski password-nya benar.
        if (! $user->is_active) {
            throw ValidationException::withMessages([
                'username' => ['Akun ini telah dinonaktifkan. Hubungi administrator.'],
            ]);
        }

        // Cabut token lama supaya tidak menumpuk tiap kali login ulang dari
        // device/browser yang sama (opsional secara keamanan, tapi rapi).
        $token = $user->createToken('dashboard-web')->plainTextToken;

        return response()->json([
            'token' => $token,
            'user' => $user->toProfilArray(),
        ]);
    }

    /** POST /api/logout — mencabut token yang sedang dipakai request ini. */
    public function logout(Request $request): JsonResponse
    {
        $request->user()?->currentAccessToken()?->delete();

        return response()->json(['message' => 'Berhasil keluar.']);
    }

    /** GET /api/me — profil user yang sedang login (dipakai frontend saat refresh halaman). */
    public function me(Request $request): JsonResponse
    {
        return response()->json($request->user()->toProfilArray());
    }
}

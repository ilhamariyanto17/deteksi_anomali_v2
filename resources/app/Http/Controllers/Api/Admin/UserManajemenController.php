<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Support\PeranPenilaian;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/**
 * CRUD Manajemen Pengguna (akun dashboard: admin & petugas kantah) — menu
 * baru khusus admin. Semua rute di sini sudah dibungkus middleware
 * `auth:sanctum` + `admin.only` di routes/api.php.
 *
 * CATATAN: ini berbeda dari PengaturanController::pengguna() yang lama
 * (masih dummy/hardcode untuk modul "Pengaturan"). Modul ini benar-benar
 * membaca & menulis ke tabel `users` sungguhan yang dipakai proses login.
 */
class UserManajemenController extends Controller
{
    /** GET /api/admin/users — daftar seluruh akun, bisa difilter pencarian & role. */
    public function index(Request $request): JsonResponse
    {
        $search = trim((string) $request->query('search', ''));
        $role = $request->query('role');

        $query = User::query()->with('kantah:id,kode,nama');

        if ($search !== '') {
            $query->where(function ($q) use ($search) {
                $q->where('name', 'like', "%{$search}%")
                    ->orWhere('username', 'like', "%{$search}%")
                    ->orWhere('email', 'like', "%{$search}%");
            });
        }

        if (in_array($role, ['admin', 'kantah'], true)) {
            $query->where('role', $role);
        }

        return response()->json([
            'data' => $query->orderBy('name')->get()->map(fn (User $u) => $u->toProfilArray() + [
                'email' => $u->email,
                'created_at' => $u->created_at,
            ]),
        ]);
    }

    /** GET /api/admin/users/{user} */
    public function show(User $user): JsonResponse
    {
        return response()->json($user->load('kantah:id,kode,nama')->toProfilArray() + ['email' => $user->email]);
    }

    /** POST /api/admin/users */
    public function store(Request $request): JsonResponse
    {
        $validated = $this->validated($request);
        $validated['password'] = $request->input('password');

        $user = User::create($validated);
        $user->load('kantah:id,kode,nama');

        return response()->json($user->toProfilArray() + ['email' => $user->email], 201);
    }

    /** PUT /api/admin/users/{user} */
    public function update(Request $request, User $user): JsonResponse
    {
        $validated = $this->validated($request, $user->id);

        // Password bersifat opsional saat edit — kalau dikosongkan, password lama tetap dipakai.
        if ($request->filled('password')) {
            $validated['password'] = $request->input('password');
        }

        // Jangan sampai admin terakhir menonaktifkan/menurunkan dirinya sendiri
        // menjadi non-admin lalu terkunci dari sistemnya sendiri.
        if ($user->id === $request->user()->id) {
            if (($validated['role'] ?? $user->role) !== 'admin') {
                return response()->json(['message' => 'Anda tidak bisa mengubah role akun Anda sendiri.'], 422);
            }
            if (array_key_exists('is_active', $validated) && ! $validated['is_active']) {
                return response()->json(['message' => 'Anda tidak bisa menonaktifkan akun Anda sendiri.'], 422);
            }
        }

        $user->update($validated);
        $user->load('kantah:id,kode,nama');

        return response()->json($user->toProfilArray() + ['email' => $user->email]);
    }

    /** DELETE /api/admin/users/{user} */
    public function destroy(Request $request, User $user): JsonResponse
    {
        if ($user->id === $request->user()->id) {
            return response()->json(['message' => 'Anda tidak bisa menghapus akun Anda sendiri.'], 422);
        }

        if ($user->role === 'admin' && User::where('role', 'admin')->count() <= 1) {
            return response()->json(['message' => 'Tidak bisa menghapus satu-satunya akun Administrator yang tersisa.'], 422);
        }

        $user->delete();

        return response()->json(['message' => "Pengguna \"{$user->name}\" berhasil dihapus."]);
    }

    private function validated(Request $request, ?int $ignoreId = null): array
    {
        $isCreate = $ignoreId === null;

        $data = $request->validate([
            'name' => ['required', 'string', 'max:150'],
            'username' => [
                'required', 'string', 'max:60', 'alpha_dash',
                Rule::unique('users', 'username')->ignore($ignoreId),
            ],
            'email' => [
                'nullable', 'email', 'max:150',
                Rule::unique('users', 'email')->ignore($ignoreId),
            ],
            'password' => [$isCreate ? 'required' : 'nullable', 'string', 'min:6'],
            'role' => ['required', Rule::in(['admin', 'kantah'])],
            'type' => ['nullable', Rule::in(['admin', 'checker', 'validator', 'operator'])],
            // Peran "admin" hanya untuk role=admin; tidak ada peran "penilai" lagi (semua validator adalah penilai).
            'peran' => ['nullable', Rule::in($request->input('role') === 'admin' ? [PeranPenilaian::ADMIN] : [])],
            'kantah_id' => [
                'nullable', 'integer', Rule::exists('kantah', 'id'),
                Rule::requiredIf(fn () => $request->input('role') === 'kantah'),
            ],
            'is_active' => ['sometimes', 'boolean'],
        ]);

        // role=admin tidak terikat kantah manapun (lihat catatan migrasi users).
        if ($data['role'] === 'admin') {
            $data['kantah_id'] = null;
            $data['peran'] = PeranPenilaian::ADMIN;
        }

        unset($data['password']); // password ditangani terpisah supaya cast 'hashed' konsisten & tidak dobel-validasi saat kosong di update

        return $data;
    }
}

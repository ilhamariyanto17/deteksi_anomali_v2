<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Controller;
use App\Models\Kantah;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

/**
 * CRUD Manajemen Kantah (Kantor Pertanahan) — menu baru khusus admin.
 * Semua rute di sini sudah dibungkus middleware `auth:sanctum` + `admin.only`
 * di routes/api.php, jadi tidak perlu cek role lagi di sini.
 */
class KantahManajemenController extends Controller
{
    /** GET /api/admin/kantah — daftar seluruh kantah + ringkasan jumlah user/project. */
    public function index(Request $request): JsonResponse
    {
        $search = trim((string) $request->query('search', ''));

        $query = Kantah::query()
            ->withCount(['users', 'datasets'])
            ->with(['provinsi:id,nama', 'kabupatenKota:id,nama']);

        if ($search !== '') {
            $query->where(function ($q) use ($search) {
                $q->where('nama', 'like', "%{$search}%")
                    ->orWhere('kode', 'like', "%{$search}%")
                    ->orWhere('wilayah', 'like', "%{$search}%");
            });
        }

        return response()->json([
            'data' => $query->orderBy('nama')->get(),
        ]);
    }

    /** GET /api/admin/kantah/{kantah} */
    public function show(Kantah $kantah): JsonResponse
    {
        $kantah->loadCount(['users', 'datasets'])->load(['provinsi:id,nama', 'kabupatenKota:id,nama']);

        return response()->json($kantah);
    }

    /** POST /api/admin/kantah */
    public function store(Request $request): JsonResponse
    {
        $validated = $this->validated($request);

        $kantah = Kantah::create($validated);
        $kantah->loadCount(['users', 'datasets'])->load(['provinsi:id,nama', 'kabupatenKota:id,nama']);

        return response()->json($kantah, 201);
    }

    /** PUT /api/admin/kantah/{kantah} */
    public function update(Request $request, Kantah $kantah): JsonResponse
    {
        $validated = $this->validated($request, $kantah->id);

        $kantah->update($validated);
        $kantah->loadCount(['users', 'datasets'])->load(['provinsi:id,nama', 'kabupatenKota:id,nama']);

        return response()->json($kantah);
    }

    /** DELETE /api/admin/kantah/{kantah} */
    public function destroy(Kantah $kantah): JsonResponse
    {
        $jumlahUser = $kantah->users()->count();
        $jumlahDataset = $kantah->datasets()->count();

        if ($jumlahUser > 0 || $jumlahDataset > 0) {
            return response()->json([
                'message' => "Kantah \"{$kantah->nama}\" tidak bisa dihapus karena masih memiliki {$jumlahUser} pengguna dan {$jumlahDataset} project. Pindahkan atau hapus data tersebut terlebih dahulu.",
            ], 422);
        }

        $kantah->delete();

        return response()->json(['message' => "Kantah \"{$kantah->nama}\" berhasil dihapus."]);
    }

    private function validated(Request $request, ?int $ignoreId = null): array
    {
        $data = $request->validate([
            'kode' => [
                'required', 'string', 'max:60', 'alpha_dash',
                Rule::unique('kantah', 'kode')->ignore($ignoreId),
            ],
            'nama' => ['required', 'string', 'max:150'],
            'wilayah' => ['nullable', 'string', 'max:150'],
            'provinsi_id' => ['nullable', 'integer', Rule::exists('wilayah_provinsis', 'id')],
            'kabupaten_kota_id' => ['nullable', 'integer', Rule::exists('kabupaten_kotas', 'id')],
        ]);

        $data['kode'] = Str::slug($data['kode'], '_');

        return $data;
    }
}

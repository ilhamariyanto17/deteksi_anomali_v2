<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\Sampling\SeedTersimpanService;
use App\Support\Sampling\SamplingGagal;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/**
 * Seed/Job tersimpan (spesifikasi v0.5, A.7) — hanya validator & admin (penilai ditolak middleware).
 *
 *  GET  /api/sampel/seed?metode=kantah|lapangan
 *  GET  /api/sampel/seed/{id}            konfigurasi + contoh sampel (pratinjau sebelum dimuat)
 *  GET  /api/sampel/seed/{id}/data       isi seed berhalaman (halaman, per, jenis, desa, q=NIB); tanpa penanda kontrol/ganda
 *  POST /api/sampel/seed/{id}/muat       pilih seed ini untuk pengguna yang memanggil (tidak menonaktifkan seed lain,
 *                                        tidak mengubah pilihan pengguna lain)
 *  POST /api/sampel/seed/{id}/duplikasi  salin menjadi draf; body.nama opsional
 *  DELETE /api/sampel/seed/{id}          hapus seed yang belum punya hasil (409 bila sudah ada item selesai/penilaian
 *                                        atau sedang dikerjakan pengguna lain)
 */
class SeedTersimpanController extends Controller
{
    public function __construct(private SeedTersimpanService $service) {}

    public function index(Request $request): JsonResponse
    {
        $metode = $request->validate(['metode' => ['required', Rule::in(['kantah', 'lapangan'])]])['metode'];

        return response()->json(['metode' => $metode, 'seed' => $this->service->daftar($request->user(), $metode)]);
    }

    public function show(Request $request, string $id): JsonResponse
    {
        return $this->jalankan(fn () => $this->service->detail($request->user(), $id));
    }

    public function data(Request $request, string $id): JsonResponse
    {
        $f = $request->validate([
            'halaman' => ['sometimes', 'integer', 'min:1'],
            'per' => ['sometimes', 'integer', 'min:10', 'max:200'],
            'jenis' => ['sometimes', 'nullable', 'string', 'max:30'],
            'desa' => ['sometimes', 'nullable', 'string', 'max:254'],
            'q' => ['sometimes', 'nullable', 'string', 'max:60'],
        ]);

        return $this->jalankan(fn () => $this->service->data($request->user(), $id, $f));
    }

    public function muat(Request $request, string $id): JsonResponse
    {
        return $this->jalankan(fn () => $this->service->muat($request->user(), $id));
    }

    public function duplikasi(Request $request, string $id): JsonResponse
    {
        $nama = $request->validate(['nama' => ['sometimes', 'nullable', 'string', 'max:80']])['nama'] ?? null;

        return $this->jalankan(fn () => $this->service->duplikasi($request->user(), $id, $nama), 201);
    }

    public function destroy(Request $request, string $id): JsonResponse
    {
        return $this->jalankan(fn () => $this->service->hapus($request->user(), $id));
    }

    private function jalankan(callable $f, int $sukses = 200): JsonResponse
    {
        try {
            return response()->json($f(), $sukses);
        } catch (SamplingGagal $e) {
            return response()->json(['message' => $e->getMessage()], $e->status);
        }
    }
}
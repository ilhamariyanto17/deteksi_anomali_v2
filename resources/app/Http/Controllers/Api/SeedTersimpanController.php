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
 *  POST /api/sampel/seed/{id}/muat       jadikan aktif; body.konfirmasi=true bila seed aktif lama sudah dikerjakan
 *  POST /api/sampel/seed/{id}/duplikasi  salin menjadi draf; body.nama opsional
 *  DELETE /api/sampel/seed/{id}          hapus seed tidak aktif yang belum dipakai (409 bila aktif atau sudah dipakai)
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

    public function muat(Request $request, string $id): JsonResponse
    {
        $konfirmasi = $request->boolean('konfirmasi');

        return $this->jalankan(fn () => $this->service->muat($request->user(), $id, $konfirmasi));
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
            // 409 = perlu konfirmasi (seed aktif lama sudah dikerjakan) atau sudah aktif.
            return response()->json(['message' => $e->getMessage()] + ($e->status === 409 ? ['perlu_konfirmasi' => true] : []), $e->status);
        }
    }
}

<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\Penilaian\TemuanTambahanService;
use App\Support\JenisPenilaian;
use App\Support\Penilaian\PenilaianGagal;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/**
 * Temuan tambahan penilai (spesifikasi v0.5, A.5):
 *  POST /api/penilaian/temuan-tambahan   simpan (status awal draft); hanya pada klaim milik sendiri
 *  GET  /api/penilaian/temuan-tambahan?klaim_asal_id=&status_usulan=&penilai=   penilai hanya miliknya
 *  POST /api/penilaian/temuan-tambahan/{id}/usulkan-lapangan   draft -> diusulkan (pembuat); 422 bila jenis/keputusan tidak memenuhi
 *  POST /api/penilaian/temuan-tambahan/{id}/keputusan-usulan   {keputusan: setujui|tolak, catatan}; hanya validator/admin; 409 bila bukan diusulkan
 */
class TemuanTambahanController extends Controller
{
    public function __construct(private TemuanTambahanService $service) {}

    public function index(Request $request): JsonResponse
    {
        $f = $request->validate([
            'klaim_asal_id' => ['nullable', 'string', 'max:20'],
            'status_usulan' => ['nullable', Rule::in(['draft', 'diusulkan', 'disetujui', 'ditolak'])],
            'penilai' => ['nullable', 'string', 'max:60'],
        ]);

        return response()->json($this->service->daftar($request->user(), $f));
    }

    public function usulkan(Request $request, string $id): JsonResponse
    {
        return $this->jalankan(fn () => $this->service->usulkan($request->user(), $id));
    }

    public function keputusanUsulan(Request $request, string $id): JsonResponse
    {
        $d = $request->validate([
            'keputusan' => ['required', Rule::in(['setujui', 'tolak'])],
            'catatan' => ['nullable', 'string', 'max:1000'],
        ]);

        return $this->jalankan(fn () => $this->service->putuskan($request->user(), $id, $d['keputusan'], $d['catatan'] ?? null));
    }

    private function jalankan(callable $f): JsonResponse
    {
        try {
            return response()->json($f());
        } catch (PenilaianGagal $e) {
            return response()->json(['message' => $e->getMessage()], $e->status);
        }
    }

    public function store(Request $request): JsonResponse
    {
        $d = $request->validate([
            'nib' => ['required', 'string', 'max:30'],
            'lat' => ['required', 'numeric', 'between:-90,90'],
            'lon' => ['required', 'numeric', 'between:-180,180'],
            'jenis_anomali' => ['required', Rule::in(JenisPenilaian::semua())],
            'keputusan' => ['required', Rule::in(JenisPenilaian::KEPUTUSAN_KANTAH)],
            'keyakinan' => ['required', 'integer', 'between:1,3'],
            'komentar' => ['nullable', 'string', 'max:2000'],
            'klaim_asal_id' => ['required', 'string', 'max:20'],
        ]);
        try {
            return response()->json($this->service->simpan($request->user(), $d), 201);
        } catch (PenilaianGagal $e) {
            return response()->json(['message' => $e->getMessage()], $e->status);
        }
    }
}

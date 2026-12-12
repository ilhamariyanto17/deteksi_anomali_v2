<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\Penilaian\BidangService;
use App\Support\Penilaian\PenilaianGagal;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * GET /api/bidang/{nib}?klaim=K-1000 — atribut bidang + jenis anomali yang sudah terdeteksi (hanya-baca, spesifikasi v0.5 A.5).
 * Tanpa skor model dan tanpa penilaian orang lain. Parameter `klaim` (opsional) membatasi pencarian ke dataset klaim itu.
 */
class BidangController extends Controller
{
    public function __construct(private BidangService $service) {}

    public function show(Request $request, string $nib): JsonResponse
    {
        $data = $request->validate(['klaim' => ['nullable', 'string', 'max:20']]);
        try {
            return response()->json($this->service->detail($request->user(), $nib, $data['klaim'] ?? null));
        } catch (PenilaianGagal $e) {
            return response()->json(['message' => $e->getMessage()], $e->status);
        }
    }
}

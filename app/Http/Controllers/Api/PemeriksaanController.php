<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\BidangTanah;
use App\Models\Pemeriksaan;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class PemeriksaanController extends Controller
{
    /** Antrian bidang yang belum diperiksa, untuk navigasi "1 dari 25" / "Berikutnya". */
    public function queue(Request $request): JsonResponse
    {
        $items = BidangTanah::where('status_anomali', 'anomali')
            ->where('status_pemeriksaan', 'belum_diperiksa')
            ->orderBy('id')
            ->get(['id', 'nib']);

        return response()->json([
            'total' => $items->count(),
            'items' => $items,
        ]);
    }

    public function show(string $nib): JsonResponse
    {
        $b = BidangTanah::with(['kecamatan', 'anomalis.jenisAnomali', 'pemeriksaan'])
            ->where('nib', $nib)->firstOrFail();

        $antrian = BidangTanah::where('status_anomali', 'anomali')->orderBy('id')->pluck('nib')->values();
        $posisi = $antrian->search($nib);

        return response()->json([
            'bidang' => $b,
            'posisi_antrian' => $posisi === false ? null : $posisi + 1,
            'total_antrian' => $antrian->count(),
            'nib_berikutnya' => $posisi !== false && $posisi + 1 < $antrian->count()
                ? $antrian[$posisi + 1] : null,
        ]);
    }

    public function store(Request $request, string $nib): JsonResponse
    {
        $validated = $request->validate([
            'keputusan_operator' => 'required|in:valid_tidak_anomali,anomali,perlu_survey_lapangan,bukan_kewenangan_bpn',
            'catatan' => 'nullable|string',
            'diperiksa_oleh' => 'nullable|string',
        ]);

        $b = BidangTanah::where('nib', $nib)->firstOrFail();

        $pemeriksaan = Pemeriksaan::create([
            'bidang_tanah_id' => $b->id,
            'keputusan_operator' => $validated['keputusan_operator'],
            'catatan' => $validated['catatan'] ?? null,
            'diperiksa_oleh' => $validated['diperiksa_oleh'] ?? 'Operator',
            'tanggal_pemeriksaan' => now(),
        ]);

        $b->update([
            'status_pemeriksaan' => 'sudah_diperiksa',
            'diperiksa_oleh' => $pemeriksaan->diperiksa_oleh,
            'status_progres' => 'verified',
        ]);

        return response()->json(['message' => 'Hasil pemeriksaan tersimpan', 'pemeriksaan' => $pemeriksaan]);
    }
}

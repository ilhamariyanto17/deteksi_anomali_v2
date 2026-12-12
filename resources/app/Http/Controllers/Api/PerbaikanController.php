<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\BidangTanah;
use App\Models\RiwayatPerbaikan;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class PerbaikanController extends Controller
{
    public function show(string $nib): JsonResponse
    {
        $b = BidangTanah::with(['kecamatan', 'riwayatPerbaikan'])
            ->where('nib', $nib)->firstOrFail();

        return response()->json([
            'bidang' => $b,
            'versi_saat_ini' => 'v'.($b->riwayatPerbaikan->count() + 1),
        ]);
    }

    public function store(Request $request, string $nib): JsonResponse
    {
        $validated = $request->validate([
            'geometry' => 'required|array',
            'luas_baru' => 'required|numeric',
            'jumlah_vertex' => 'required|integer',
            'dibuat_oleh' => 'nullable|string',
            'keterangan' => 'nullable|string',
        ]);

        $b = BidangTanah::where('nib', $nib)->firstOrFail();
        $luasAwal = $b->luas_geometri;
        $selisih = round($validated['luas_baru'] - $luasAwal, 2);
        $selisihPersen = $luasAwal > 0 ? round(($selisih / $luasAwal) * 100, 2) : 0;

        $riwayat = RiwayatPerbaikan::create([
            'bidang_tanah_id' => $b->id,
            'versi' => 'v'.($b->riwayatPerbaikan()->count() + 1),
            'luas_awal' => $luasAwal,
            'luas_baru' => $validated['luas_baru'],
            'selisih' => $selisih,
            'selisih_persen' => $selisihPersen,
            'jumlah_vertex' => $validated['jumlah_vertex'],
            'geometry' => $validated['geometry'],
            'dibuat_oleh' => $validated['dibuat_oleh'] ?? 'Operator',
            'keterangan' => $validated['keterangan'] ?? 'Penyesuaian batas sesuai hasil validasi.',
        ]);

        $b->update([
            'geometry' => $validated['geometry'],
            'luas_geometri' => $validated['luas_baru'],
            'jumlah_vertex' => $validated['jumlah_vertex'],
            'status_progres' => 'corrected',
        ]);

        return response()->json(['message' => 'Perubahan geometri tersimpan', 'riwayat' => $riwayat]);
    }

    public function riwayat(string $nib): JsonResponse
    {
        $b = BidangTanah::where('nib', $nib)->firstOrFail();

        return response()->json($b->riwayatPerbaikan()->orderByDesc('created_at')->get());
    }
}

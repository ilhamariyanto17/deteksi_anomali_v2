<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Anomali;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class AnomaliController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $query = Anomali::with(['bidangTanah.kecamatan', 'jenisAnomali']);

        if ($request->filled('jenis_anomali_id')) {
            $query->where('jenis_anomali_id', $request->jenis_anomali_id);
        }

        if ($request->filled('tingkat')) {
            $query->whereIn('tingkat_keparahan', (array) $request->tingkat);
        }

        if ($request->filled('kecamatan_id')) {
            $query->whereHas('bidangTanah', fn ($q) => $q->where('kecamatan_id', $request->kecamatan_id));
        }

        if ($request->filled('search')) {
            $s = $request->search;
            $query->whereHas('bidangTanah', fn ($q) => $q->where('nib', 'like', "%{$s}%"));
        }

        if ($request->filled('luas_min')) {
            $query->where('luas_overlap', '>=', $request->luas_min);
        }
        if ($request->filled('luas_max')) {
            $query->where('luas_overlap', '<=', $request->luas_max);
        }

        $perPage = (int) $request->input('per_page', 25);
        $paginated = $query->orderByDesc('created_at')->paginate($perPage);

        $data = $paginated->getCollection()->map(fn (Anomali $a) => $this->transform($a));

        return response()->json([
            'data' => $data,
            'meta' => [
                'current_page' => $paginated->currentPage(),
                'last_page'    => $paginated->lastPage(),
                'per_page'     => $paginated->perPage(),
                'total'        => $paginated->total(),
            ],
        ]);
    }

    public function stats(Request $request): JsonResponse
    {
        $query = Anomali::query();

        if ($request->filled('jenis_anomali_id')) {
            $query->where('jenis_anomali_id', $request->jenis_anomali_id);
        }

        return response()->json([
            'total'  => (clone $query)->count(),
            'tinggi' => (clone $query)->where('tingkat_keparahan', 'tinggi')->count(),
            'sedang' => (clone $query)->where('tingkat_keparahan', 'sedang')->count(),
            'rendah' => (clone $query)->where('tingkat_keparahan', 'rendah')->count(),
        ]);
    }

    public function show(string $nib): JsonResponse
    {
        $anomali = Anomali::with(['bidangTanah.kecamatan', 'jenisAnomali'])
            ->whereHas('bidangTanah', fn ($q) => $q->where('nib', $nib))
            ->firstOrFail();

        return response()->json($this->transform($anomali, true));
    }

    private function transform(Anomali $a, bool $detail = false): array
    {
        $b = $a->bidangTanah;

        $base = [
            'id' => $a->id,
            'nib' => $b->nib,
            'jenis_anomali' => $a->jenisAnomali->nama,
            'jenis_anomali_kode' => $a->jenisAnomali->kode,
            'tingkat_keparahan' => $a->tingkat_keparahan,
            'luas_overlap' => $a->luas_overlap,
            'luas_su' => $b->luas_su,
            'luas_geometri' => $b->luas_geometri,
            'kecamatan' => $b->kecamatan->nama ?? null,
            'desa_kelurahan' => $b->desa_kelurahan,
            'status' => $a->status,
            'status_pemeriksaan' => $b->status_pemeriksaan,
        ];

        if ($detail) {
            $base['catatan_deteksi_ai'] = $a->catatan_deteksi_ai;
            $base['rekomendasi'] = $a->rekomendasi;
            $base['bidang_tanggetangga'] = 2;
            $base['geometry'] = $b->geometry;
            $base['geometry_su'] = $b->geometry_su;
            $base['center_lat'] = $b->center_lat;
            $base['center_lng'] = $b->center_lng;
        }

        return $base;
    }
}

<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\BidangTanah;
use App\Models\Kecamatan;
use Illuminate\Http\JsonResponse;

class WilayahController extends Controller
{
    public function index(): JsonResponse
    {
        $kecamatan = Kecamatan::orderBy('nama')->get(['id', 'nama', 'kabupaten']);

        $desa = BidangTanah::select('desa_kelurahan', 'kecamatan_id')
            ->distinct()
            ->orderBy('desa_kelurahan')
            ->get();

        return response()->json([
            'kabupaten'  => ['Kab. Sleman'],
            'tahun_data' => [2022, 2023, 2024],
            'kecamatan'  => $kecamatan,
            'desa'       => $desa,
        ]);
    }
}

<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\KabupatenKota;
use App\Models\WilayahDesa;
use App\Models\WilayahKecamatan;
use App\Models\WilayahProvinsi;
use Illuminate\Http\JsonResponse;

/**
 * Referensi wilayah administratif nasional (Provinsi -> Kab/Kota -> Kecamatan -> Desa),
 * dipakai untuk dropdown berjenjang. Terpisah total dari modul demo anomali Kab. Sleman
 * (yang tetap pakai /wilayah -> WilayahController) maupun dari tabel "provinsis" lama
 * yang dipakai KantorBpn/PublikController.
 */
class WilayahAdministratifController extends Controller
{
    public function provinsi(): JsonResponse
    {
        return response()->json([
            'data' => WilayahProvinsi::orderBy('nama')->get(['id', 'kode', 'nama', 'lat', 'lng']),
        ]);
    }

    public function kabupatenKota(int $provinsiId): JsonResponse
    {
        return response()->json([
            'data' => KabupatenKota::where('provinsi_id', $provinsiId)
                ->orderBy('nama')
                ->get(['id', 'kode', 'nama', 'tipe', 'lat', 'lng']),
        ]);
    }

    public function kecamatan(int $kabupatenKotaId): JsonResponse
    {
        return response()->json([
            'data' => WilayahKecamatan::where('kabupaten_kota_id', $kabupatenKotaId)
                ->orderBy('nama')
                ->get(['id', 'kode', 'nama', 'lat', 'lng']),
        ]);
    }

    public function desa(int $kecamatanId): JsonResponse
    {
        return response()->json([
            'data' => WilayahDesa::where('kecamatan_id', $kecamatanId)
                ->orderBy('nama')
                ->get(['id', 'kode', 'nama', 'lat', 'lng', 'koordinat_estimasi']),
        ]);
    }
}

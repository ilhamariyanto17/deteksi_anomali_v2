<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Petugas;
use Illuminate\Http\JsonResponse;

class MonitoringController extends Controller
{
    public function index(): JsonResponse
    {
        $totalTugas = 125210;

        $progresPerStatus = [
            ['status' => 'Detected',  'jumlah' => 125210, 'persen' => 100.0],
            ['status' => 'Verified',  'jumlah' => 119195, 'persen' => 95.2],
            ['status' => 'Assigned',  'jumlah' => 102234, 'persen' => 81.6],
            ['status' => 'Corrected', 'jumlah' => 87683,  'persen' => 70.0],
            ['status' => 'Approved',  'jumlah' => 75827,  'persen' => 60.6],
        ];

        $progresPerKecamatan = [
            ['nama' => 'Ngaglik', 'progres_persen' => 92.1, 'sisa' => 1489],
            ['nama' => 'Depok',   'progres_persen' => 89.3, 'sisa' => 1700],
            ['nama' => 'Godean',  'progres_persen' => 67.6, 'sisa' => 1782],
            ['nama' => 'Mlati',   'progres_persen' => 90.2, 'sisa' => 1305],
            ['nama' => 'Kalasan', 'progres_persen' => 91.7, 'sisa' => 1019],
        ];

        return response()->json([
            'total_tugas' => $totalTugas,
            'sudah_dikerjakan' => ['jumlah' => 119195, 'persen' => 95.13],
            'dalam_proses' => ['jumlah' => 4285, 'persen' => 3.42],
            'selesai' => ['jumlah' => 115027, 'persen' => 91.71],
            'belum_dikerjakan' => ['jumlah' => 6015, 'persen' => 4.87],
            'progres_per_status' => $progresPerStatus,
            'progres_per_kecamatan' => $progresPerKecamatan,
            'kinerja_petugas' => Petugas::orderByDesc('produktivitas')->get(),
        ]);
    }
}

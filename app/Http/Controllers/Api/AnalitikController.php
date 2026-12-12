<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\BidangTanah;
use Illuminate\Http\JsonResponse;

class AnalitikController extends Controller
{
    /** Titik kepadatan anomali untuk heatmap Leaflet.heat. */
    public function heatmap(): JsonResponse
    {
        $points = BidangTanah::where('status_anomali', 'anomali')
            ->get(['center_lat', 'center_lng', 'tingkat_keparahan'])
            ->map(function ($b) {
                $bobot = match ($b->tingkat_keparahan) {
                    'tinggi' => 1.0,
                    'sedang' => 0.6,
                    default => 0.3,
                };

                return [$b->center_lat, $b->center_lng, $bobot];
            });

        return response()->json([
            'points' => $points,
            'insight' => [
                'Kepadatan anomali tertinggi di wilayah Sleman bagian utara.',
                'Sebagian besar anomali dipengaruhi oleh Overlap - Gap dan Perbedaan Luas SU & Geometri.',
                'Prediksi menunjukkan wilayah utara berpotensi memiliki anomali tinggi pada tahun berikutnya.',
            ],
        ]);
    }

    public function korelasi(): JsonResponse
    {
        return response()->json([
            'deskripsi' => 'Korelasi antara kepadatan bidang dan tingkat anomali per kecamatan',
            'data' => \App\Models\Kecamatan::get(['nama', 'total_bidang', 'total_anomali'])
                ->map(fn ($k) => [
                    'kecamatan' => $k->nama,
                    'total_bidang' => $k->total_bidang,
                    'total_anomali' => $k->total_anomali,
                    'rasio_persen' => $k->total_bidang > 0
                        ? round(($k->total_anomali / $k->total_bidang) * 100, 2) : 0,
                ]),
        ]);
    }

    public function klaster(): JsonResponse
    {
        return response()->json([
            'deskripsi' => 'Klaster wilayah berdasarkan pola anomali dominan',
            'klaster' => [
                ['nama' => 'Klaster Utara', 'dominan' => 'Overlap - Gap', 'kecamatan' => ['Ngaglik', 'Sleman']],
                ['nama' => 'Klaster Timur', 'dominan' => 'Tidak pada Posisi Sebenarnya', 'kecamatan' => ['Kalasan', 'Berbah']],
                ['nama' => 'Klaster Barat', 'dominan' => 'Area Non-Bidang (Tutupan Lahan)', 'kecamatan' => ['Godean', 'Minggir', 'Seyegan']],
                ['nama' => 'Klaster Selatan', 'dominan' => 'Perbedaan Luas SU & Geometri', 'kecamatan' => ['Depok', 'Mlati']],
            ],
        ]);
    }

    public function prediksi(): JsonResponse
    {
        return response()->json([
            'deskripsi' => 'Proyeksi tren anomali 6 bulan ke depan berdasarkan pola historis',
            'proyeksi' => [
                ['bulan' => 'Jul', 'perkiraan' => 121500],
                ['bulan' => 'Agu', 'perkiraan' => 118200],
                ['bulan' => 'Sep', 'perkiraan' => 115800],
                ['bulan' => 'Okt', 'perkiraan' => 112100],
                ['bulan' => 'Nov', 'perkiraan' => 109300],
                ['bulan' => 'Des', 'perkiraan' => 105700],
            ],
        ]);
    }

    public function temporal(): JsonResponse
    {
        return response()->json([
            'deskripsi' => 'Pola temporal deteksi dan penyelesaian anomali per bulan',
            'data' => \App\Models\TrendAnomaliBulanan::orderBy('urutan')->get(['bulan', 'jumlah']),
        ]);
    }
}

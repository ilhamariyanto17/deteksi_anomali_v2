<?php

namespace Database\Seeders;

use App\Models\KantorBpn;
use App\Models\Provinsi;
use Illuminate\Database\Seeder;

class ProvinsiKantorSeeder extends Seeder
{
    public function run(): void
    {
        // [nama, kode, lat, lng (ibu kota), jumlah_kantor]
        $rows = [
            ['Aceh', 'AC', -5.548, 95.323, 9],
            ['Sumatera Utara', 'SU', 3.595, 98.672, 24],
            ['Sumatera Barat', 'SB', -0.947, 100.417, 10],
            ['Riau', 'RI', 0.533, 101.450, 15],
            ['Jambi', 'JA', -1.610, 103.610, 9],
            ['Sumatera Selatan', 'SS', -2.990, 104.756, 11],
            ['Bengkulu', 'BE', -3.795, 102.259, 6],
            ['Lampung', 'LA', -5.429, 105.261, 13],
            ['Kepulauan Bangka Belitung', 'BB', -2.132, 106.114, 5],
            ['Kepulauan Riau', 'KR', 0.919, 104.458, 6],
            ['DKI Jakarta', 'JK', -6.208, 106.845, 32],
            ['Jawa Barat', 'JB', -6.917, 107.619, 56],
            ['Jawa Tengah', 'JT', -6.966, 110.417, 48],
            ['DI Yogyakarta', 'YO', -7.797, 110.370, 12],
            ['Jawa Timur', 'JI', -7.250, 112.768, 52],
            ['Banten', 'BT', -6.120, 106.150, 17],
            ['Bali', 'BA', -8.409, 115.189, 14],
            ['Nusa Tenggara Barat', 'NB', -8.583, 116.116, 10],
            ['Nusa Tenggara Timur', 'NT', -10.178, 123.607, 8],
            ['Kalimantan Barat', 'KB', -0.026, 109.342, 18],
            ['Kalimantan Tengah', 'KT', -2.209, 113.916, 9],
            ['Kalimantan Selatan', 'KS', -3.319, 114.590, 11],
            ['Kalimantan Timur', 'KI', -0.502, 117.153, 14],
            ['Kalimantan Utara', 'KU', 2.837, 117.368, 5],
            ['Sulawesi Utara', 'SA', 1.474, 124.842, 9],
            ['Sulawesi Tengah', 'ST', -0.897, 119.878, 8],
            ['Sulawesi Selatan', 'SN', -5.147, 119.432, 21],
            ['Sulawesi Tenggara', 'SG', -3.995, 122.514, 8],
            ['Gorontalo', 'GO', 0.543, 123.056, 5],
            ['Sulawesi Barat', 'SR', -2.676, 118.887, 5],
            ['Maluku', 'MA', -3.695, 128.181, 8],
            ['Maluku Utara', 'MU', 0.789, 127.384, 12],
            ['Papua Barat', 'PB', -0.865, 134.061, 10],
            ['Papua', 'PA', -2.533, 140.717, 8],
        ];

        foreach ($rows as [$nama, $kode, $lat, $lng, $jumlahKantor]) {
            $totalBidang = $jumlahKantor * random_int(9000, 13000);
            $totalAnomali = (int) round($totalBidang * (random_int(700, 1100) / 10000));

            $provinsi = Provinsi::create([
                'nama' => $nama,
                'kode' => $kode,
                'lat' => $lat,
                'lng' => $lng,
                'jumlah_kantor' => $jumlahKantor,
                'total_bidang' => $totalBidang,
                'total_anomali' => $totalAnomali,
            ]);

            $jumlahSampelKantor = max(1, min(4, (int) ceil($jumlahKantor / 8)));

            for ($i = 0; $i < $jumlahSampelKantor; $i++) {
                $jitterLat = $lat + (mt_rand(-800, 800) / 10000);
                $jitterLng = $lng + (mt_rand(-800, 800) / 10000);
                $totalBidangKantor = random_int(8000, 15000);
                $totalAnomaliKantor = (int) round($totalBidangKantor * (random_int(700, 1200) / 10000));

                KantorBpn::create([
                    'provinsi_id' => $provinsi->id,
                    'nama' => $i === 0
                        ? "Kantor Pertanahan Kota {$nama}"
                        : "Kantor Pertanahan Kabupaten {$nama} " . ($i + 1),
                    'kabupaten_kota' => $i === 0 ? "Kota {$nama}" : "Kabupaten {$nama} " . ($i + 1),
                    'tipe' => $i === 0 ? 'Kantor Wilayah' : 'Kabupaten/Kota',
                    'lat' => $jitterLat,
                    'lng' => $jitterLng,
                    'total_bidang' => $totalBidangKantor,
                    'total_anomali' => $totalAnomaliKantor,
                    'persentase_anomali' => round(($totalAnomaliKantor / $totalBidangKantor) * 100, 2),
                ]);
            }
        }
    }
}

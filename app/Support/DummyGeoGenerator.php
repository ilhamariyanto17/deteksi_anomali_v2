<?php

namespace App\Support;

/**
 * Generator data bidang tanah dummy yang deterministik (seeded) per kantor,
 * dipakai untuk menampilkan sebaran bidang & anomali di peta publik tanpa
 * perlu menyimpan jutaan baris di database untuk setiap kantor.
 */
class DummyGeoGenerator
{
    private int $seed;

    public function __construct(int $seed)
    {
        $this->seed = $seed;
    }

    private function rand(): float
    {
        $this->seed = ($this->seed * 9301 + 49297) % 233280;
        return $this->seed / 233280;
    }

    public function buildPolygon(float $lat, float $lng, float $size): array
    {
        $j = fn () => ($this->rand() - 0.5) * $size * 0.5;
        $points = [
            [$lng - $size + $j(), $lat - $size + $j()],
            [$lng + $size + $j(), $lat - $size + $j()],
            [$lng + $size + $j(), $lat + $size + $j()],
            [$lng - $size + $j(), $lat + $size + $j()],
        ];
        $points[] = $points[0];

        return ['type' => 'Polygon', 'coordinates' => [$points]];
    }

    /** Menghasilkan sampel bidang tanah (beberapa anomali, beberapa sehat) di sekitar titik kantor. */
    public function generateBidangSekitarKantor(float $lat, float $lng, int $jumlah = 24): array
    {
        $jenisAnomaliNama = ['Overlap - Gap', 'Tidak pada Posisi Sebenarnya', 'Area Non-Bidang (Tutupan Lahan)', 'Perbedaan Luas SU & Geometri', 'Anomali Luas'];
        $list = [];

        for ($i = 0; $i < $jumlah; $i++) {
            $isAnomali = $this->rand() < 0.35;
            $plat = $lat + ($this->rand() - 0.5) * 0.05;
            $plng = $lng + ($this->rand() - 0.5) * 0.05;
            $tingkat = $isAnomali ? ['tinggi', 'sedang', 'rendah'][intdiv((int) ($this->rand() * 300), 100)] : 'tidak_ada';
            $luasSu = 80 + (int) ($this->rand() * 800);
            $selisihPersen = $isAnomali ? round(3 + $this->rand() * 18, 2) : round($this->rand() * 1.2, 2);
            $luasGeometri = round($luasSu * (1 + $selisihPersen / 100 * ($this->rand() > 0.5 ? 1 : -1)), 2);

            $list[] = [
                'id' => $i + 1,
                'nib' => sprintf('%02d.%02d.%04d.%05d', (int) (10 + $this->rand() * 80), (int) (1 + $this->rand() * 20), (int) (100 + $this->rand() * 800), (int) (1000 + $this->rand() * 90000)),
                'status_anomali' => $isAnomali ? 'anomali' : 'sehat',
                'tingkat_keparahan' => $tingkat,
                'jenis_anomali' => $isAnomali ? $jenisAnomaliNama[(int) ($this->rand() * count($jenisAnomaliNama)) % count($jenisAnomaliNama)] : null,
                'luas_su' => $luasSu,
                'luas_geometri' => $luasGeometri,
                'selisih_persen' => $selisihPersen,
                'center_lat' => $plat,
                'center_lng' => $plng,
                'geometry' => $this->buildPolygon($plat, $plng, 0.0003 + $this->rand() * 0.0005),
            ];
        }

        return $list;
    }
}

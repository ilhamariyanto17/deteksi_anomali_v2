<?php

namespace App\Support\Penilaian;

/**
 * Proyeksi WGS84 (lon, lat derajat) -> TM-3 BPN (x, y meter), rumus Snyder (Transverse Mercator
 * ellipsoidal). Kebalikannya sudah ada di App\Support\PrjTransformer (untuk impor SHP).
 *
 * Zona TM-3: lebar 3°, meridian tengah = floor(lon/3)*3 + 1,5. Nomor zona mengikuti UTM
 * (6°) dengan sufiks .1 (separuh barat) atau .2 (separuh timur): 106,5° BT = zona 48.2.
 */
final class Tm3
{
    /** @return array{x:float,y:float,zona:string,meridian:float} */
    public static function maju(float $lon, float $lat, ?array $cfg = null): array
    {
        $c = $cfg ?? config('penilaian.tm3');
        $lon0 = self::meridianTengah($lon);
        $a = (float) $c['a'];
        $f = 1 / (float) $c['inv_f'];
        $e2 = $f * (2 - $f);
        $ep2 = $e2 / (1 - $e2);
        $phi = deg2rad($lat);
        $dl = deg2rad($lon - $lon0);

        $sin = sin($phi);
        $cos = cos($phi);
        $tan = tan($phi);
        $n = $a / sqrt(1 - $e2 * $sin ** 2);
        $t = $tan ** 2;
        $cc = $ep2 * $cos ** 2;
        $aa = $dl * $cos;
        $m = $a * (
            (1 - $e2 / 4 - 3 * $e2 ** 2 / 64 - 5 * $e2 ** 3 / 256) * $phi
            - (3 * $e2 / 8 + 3 * $e2 ** 2 / 32 + 45 * $e2 ** 3 / 1024) * sin(2 * $phi)
            + (15 * $e2 ** 2 / 256 + 45 * $e2 ** 3 / 1024) * sin(4 * $phi)
            - (35 * $e2 ** 3 / 3072) * sin(6 * $phi)
        );

        $k0 = (float) $c['k0'];
        $x = $k0 * $n * ($aa + (1 - $t + $cc) * $aa ** 3 / 6
            + (5 - 18 * $t + $t ** 2 + 72 * $cc - 58 * $ep2) * $aa ** 5 / 120) + (float) $c['false_easting'];
        $y = $k0 * ($m + $n * $tan * ($aa ** 2 / 2
            + (5 - $t + 9 * $cc + 4 * $cc ** 2) * $aa ** 4 / 24
            + (61 - 58 * $t + $t ** 2 + 600 * $cc - 330 * $ep2) * $aa ** 6 / 720))
            + ($lat < 0 ? (float) $c['false_northing_selatan'] : (float) $c['false_northing_utara']);

        return ['x' => $x, 'y' => $y, 'zona' => self::namaZona($lon), 'meridian' => $lon0];
    }

    public static function meridianTengah(float $lon): float
    {
        return floor($lon / 3) * 3 + 1.5;
    }

    /** Mis. "48.2". */
    public static function namaZona(float $lon): string
    {
        $utm = (int) floor(($lon + 180) / 6) + 1;
        $cmUtm = 6 * $utm - 183;

        return $utm.'.'.(self::meridianTengah($lon) > $cmUtm ? '2' : '1');
    }
}

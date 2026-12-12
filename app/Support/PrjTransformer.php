<?php

namespace App\Support;

/**
 * Membaca file .prj (WKT ESRI) dan, bila sistem koordinatnya proyeksi
 * Transverse Mercator (mis. TM-3 zone yang dipakai BPN, atau UTM),
 * menyediakan transformasi balik (inverse) dari koordinat proyeksi (meter)
 * ke WGS84 (lintang/bujur derajat) memakai rumus Snyder standar.
 *
 * Jika .prj sudah geografis (GEOGCS saja, tanpa PROJCS) atau tidak
 * ditemukan, toWgs84() mengembalikan koordinat apa adanya (dianggap
 * sudah WGS84 lon/lat).
 */
class PrjTransformer
{
    private bool $isProjected = false;

    private float $a = 6378137.0;          // semi-major axis (default WGS84)
    private float $invF = 298.257223563;   // inverse flattening (default WGS84)
    private float $falseEasting = 0.0;
    private float $falseNorthing = 0.0;
    private float $centralMeridian = 0.0;  // derajat
    private float $scaleFactor = 1.0;

    public static function fromPrjFile(?string $path): self
    {
        $instance = new self();
        if ($path && is_file($path)) {
            $instance->parse((string) file_get_contents($path));
        }

        return $instance;
    }

    private function parse(string $wkt): void
    {
        if (! str_contains($wkt, 'PROJCS')) {
            return; // sudah geografis (GEOGCS saja) → tidak perlu transformasi
        }

        // Hanya menangani proyeksi Transverse Mercator (dipakai TM-3 BPN & UTM).
        // Proyeksi lain di luar ini akan diperlakukan sebagai "tidak dikenal"
        // dan koordinat dibiarkan apa adanya (lebih aman daripada memaksakan
        // rumus yang salah).
        if (! str_contains($wkt, 'Transverse_Mercator')) {
            return;
        }

        $this->isProjected = true;

        if (preg_match('/SPHEROID\[[^,]+,\s*(-?[\d.]+(?:[eE][+-]?\d+)?),\s*(-?[\d.]+(?:[eE][+-]?\d+)?)/', $wkt, $m)) {
            $this->a = (float) $m[1];
            $this->invF = (float) $m[2];
        }

        $this->falseEasting = $this->ambilParameter($wkt, 'False_Easting') ?? 0.0;
        $this->falseNorthing = $this->ambilParameter($wkt, 'False_Northing') ?? 0.0;
        $this->centralMeridian = $this->ambilParameter($wkt, 'Central_Meridian') ?? 0.0;
        $this->scaleFactor = $this->ambilParameter($wkt, 'Scale_Factor') ?? 1.0;
    }

    private function ambilParameter(string $wkt, string $nama): ?float
    {
        if (preg_match('/PARAMETER\["'.preg_quote($nama, '/').'",\s*(-?[\d.]+(?:[eE][+-]?\d+)?)/i', $wkt, $m)) {
            return (float) $m[1];
        }

        return null;
    }

    public function isProjected(): bool
    {
        return $this->isProjected;
    }

    /** Transformasi 1 titik (x, y) meter proyeksi → [lon, lat] derajat WGS84. */
    public function toWgs84(float $x, float $y): array
    {
        if (! $this->isProjected) {
            return [$x, $y]; // sudah dianggap lon/lat
        }

        $a = $this->a;
        $f = 1 / $this->invF;
        $e2 = $f * (2 - $f);
        $e1 = (1 - sqrt(1 - $e2)) / (1 + sqrt(1 - $e2));
        $k0 = $this->scaleFactor ?: 1.0;
        $lon0 = deg2rad($this->centralMeridian);

        $xMeter = $x - $this->falseEasting;
        $yMeter = $y - $this->falseNorthing;

        $m = $yMeter / $k0;
        $mu = $m / ($a * (1 - $e2 / 4 - 3 * $e2 ** 2 / 64 - 5 * $e2 ** 3 / 256));

        $phi1 = $mu
            + (3 * $e1 / 2 - 27 * $e1 ** 3 / 32) * sin(2 * $mu)
            + (21 * $e1 ** 2 / 16 - 55 * $e1 ** 4 / 32) * sin(4 * $mu)
            + (151 * $e1 ** 3 / 96) * sin(6 * $mu)
            + (1097 * $e1 ** 4 / 512) * sin(8 * $mu);

        $ePrime2 = $e2 / (1 - $e2);
        $c1 = $ePrime2 * cos($phi1) ** 2;
        $t1 = tan($phi1) ** 2;
        $n1 = $a / sqrt(1 - $e2 * sin($phi1) ** 2);
        $r1 = $a * (1 - $e2) / (1 - $e2 * sin($phi1) ** 2) ** 1.5;
        $d = $xMeter / ($n1 * $k0);

        $lat = $phi1 - ($n1 * tan($phi1) / $r1) * (
            $d ** 2 / 2
            - (5 + 3 * $t1 + 10 * $c1 - 4 * $c1 ** 2 - 9 * $ePrime2) * $d ** 4 / 24
            + (61 + 90 * $t1 + 298 * $c1 + 45 * $t1 ** 2 - 252 * $ePrime2 - 3 * $c1 ** 2) * $d ** 6 / 720
        );

        $lon = $lon0 + (
            $d
            - (1 + 2 * $t1 + $c1) * $d ** 3 / 6
            + (5 - 2 * $c1 + 28 * $t1 - 3 * $c1 ** 2 + 8 * $ePrime2 + 24 * $t1 ** 2) * $d ** 5 / 120
        ) / cos($phi1);

        return [rad2deg($lon), rad2deg($lat)];
    }
}
<?php

namespace App\Support\Penilaian;

/**
 * Statistik untuk rekap penilaian (spesifikasi A.4). Rumusnya sama dengan
 * paket integrasi (shared/metrics.js) supaya angka server dan tampilan klien
 * konsisten.
 */
final class Statistik
{
    private const Z = 1.96;

    /**
     * Interval kepercayaan Wilson 95% untuk proporsi $x dari $n.
     *   pusat = (p + z²/2n) / (1 + z²/n)
     *   setengah lebar = z·√(p(1−p)/n + z²/4n²) / (1 + z²/n)
     *
     * @return array{p:float,lo:float,hi:float,n:int}|null  null bila n = 0
     */
    public static function wilson(int $x, int $n): ?array
    {
        if ($n <= 0) {
            return null;
        }
        $z2 = self::Z ** 2;
        $p = $x / $n;
        $penyebut = 1 + $z2 / $n;
        $pusat = ($p + $z2 / (2 * $n)) / $penyebut;
        $lebar = self::Z * sqrt($p * (1 - $p) / $n + $z2 / (4 * $n * $n)) / $penyebut;

        return [
            'p' => $p,
            'lo' => max(0.0, $pusat - $lebar),
            'hi' => min(1.0, $pusat + $lebar),
            'n' => $n,
        ];
    }

    /**
     * Cohen's kappa: κ = (p_o − p_e) / (1 − p_e) atas pasangan penilaian ganda.
     * Penilai 1 = yang lebih dulu menyimpan, penilai 2 = yang kemudian.
     *
     * @param  array<int,array{0:string,1:string}>  $pasangan  [[kategori penilai 1, kategori penilai 2], …]
     * @return float|null  null bila tidak ada pasangan atau κ tak terdefinisi (p_e = 1)
     */
    public static function kappa(array $pasangan): ?float
    {
        $n = count($pasangan);
        if ($n === 0) {
            return null;
        }
        $setuju = 0;
        $a = [];
        $b = [];
        foreach ($pasangan as [$k1, $k2]) {
            $setuju += $k1 === $k2 ? 1 : 0;
            $a[$k1] = ($a[$k1] ?? 0) + 1;
            $b[$k2] = ($b[$k2] ?? 0) + 1;
        }
        $po = $setuju / $n;
        $pe = 0.0;
        foreach (array_unique(array_merge(array_keys($a), array_keys($b))) as $k) {
            $pe += (($a[$k] ?? 0) / $n) * (($b[$k] ?? 0) / $n);
        }

        return abs(1 - $pe) < 1e-12 ? null : ($po - $pe) / (1 - $pe);
    }

    /** Median (rata-rata dua nilai tengah bila n genap). null bila kosong. */
    public static function median(array $nilai): ?float
    {
        $v = array_values(array_map('floatval', $nilai));
        $n = count($v);
        if ($n === 0) {
            return null;
        }
        sort($v);

        return $n % 2 ? $v[intdiv($n, 2)] : ($v[$n / 2 - 1] + $v[$n / 2]) / 2;
    }

    /**
     * Akurasi posisi dari vektor pergeseran (spesifikasi B.5, NSSDA):
     *   RMSE_x = √(Σdx²/n), RMSE_y = √(Σdy²/n), RMSE_r = √(RMSE_x² + RMSE_y²), CE95 = 1,7308 × RMSE_r
     * (CE95 mengasumsikan RMSE_x ≈ RMSE_y). Median besar pergeseran dilaporkan sebagai deskriptif.
     *
     * @param  array<int,float>  $dx
     * @param  array<int,float>  $dy
     * @return array{n:int,rmse_x:float,rmse_y:float,rmse_r:float,ce95:float,median_besar:float}|null  null bila kosong
     */
    public static function akurasiPosisi(array $dx, array $dy): ?array
    {
        $n = min(count($dx), count($dy));
        if ($n === 0) {
            return null;
        }
        $dx = array_slice(array_values($dx), 0, $n);
        $dy = array_slice(array_values($dy), 0, $n);
        $rx = sqrt(array_sum(array_map(fn ($v) => $v * $v, $dx)) / $n);
        $ry = sqrt(array_sum(array_map(fn ($v) => $v * $v, $dy)) / $n);
        $rr = sqrt($rx * $rx + $ry * $ry);

        return [
            'n' => $n,
            'rmse_x' => $rx,
            'rmse_y' => $ry,
            'rmse_r' => $rr,
            'ce95' => 1.7308 * $rr,
            'median_besar' => self::median(array_map(fn ($a, $b) => hypot($a, $b), $dx, $dy)),
        ];
    }

    public const ARAH = ['utara', 'timur laut', 'timur', 'tenggara', 'selatan', 'barat daya', 'barat', 'barat laut'];

    /** Azimut (derajat dari utara, searah jarum jam) vektor (dx = Timur, dy = Utara), 0 ≤ az < 360. */
    public static function azimut(float $dx, float $dy): float
    {
        return fmod(rad2deg(atan2($dx, $dy)) + 360, 360);
    }

    /** Nama arah 8 penjuru (sektor 45°, utara = −22,5° s.d. +22,5°). */
    public static function namaArah(float $azimut): string
    {
        return self::ARAH[((int) round($azimut / 45)) % 8];
    }

    /**
     * Sebaran arah pergeseran per 8 penjuru (deskriptif).
     *
     * @return array<int,array{arah:string,jumlah:int}>
     */
    public static function sebaranArah(array $dx, array $dy): array
    {
        $hitung = array_fill(0, 8, 0);
        foreach (array_map(null, array_values($dx), array_values($dy)) as [$a, $b]) {
            if (hypot((float) $a, (float) $b) > 0) { // vektor nol tidak punya arah
                $hitung[((int) round(self::azimut((float) $a, (float) $b) / 45)) % 8]++;
            }
        }

        return array_map(fn ($i) => ['arah' => self::ARAH[$i], 'jumlah' => $hitung[$i]], array_keys($hitung));
    }
}

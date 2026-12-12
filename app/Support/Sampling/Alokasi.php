<?php

namespace App\Support\Sampling;

/**
 * Pembagian jumlah sampel ke strata secara proporsional (metode sisa terbesar /
 * largest remainder), dengan batas atas per strata (populasi). Hanya aritmatika
 * bilangan bulat sehingga hasilnya eksak dan deterministik.
 */
final class Alokasi
{
    /**
     * @param  int  $total  jumlah yang dibagikan
     * @param  array<int|string,int|float>  $bobot  bobot per strata (mis. populasi); dibulatkan ke int
     * @param  array<int|string,int>|null  $batas  batas atas per strata (mis. populasi); null = tanpa batas
     * @return array<int|string,int>  jumlah per strata, urutan kunci sama dengan $bobot
     */
    public static function proporsional(int $total, array $bobot, ?array $batas = null): array
    {
        $kunci = array_keys($bobot);
        $hasil = array_fill_keys($kunci, 0);
        $w = array_map(fn ($v) => max(0, (int) $v), $bobot);
        $cap = [];
        foreach ($kunci as $k) {
            $cap[$k] = $batas === null ? PHP_INT_MAX : max(0, (int) ($batas[$k] ?? 0));
        }

        $total = max(0, min($total, $batas === null ? $total : array_sum($cap)));
        if ($total === 0 || $kunci === []) {
            return $hasil;
        }

        // Bila semua bobot nol, bagi rata.
        if (array_sum($w) === 0) {
            $w = array_fill_keys($kunci, 1);
        }

        $sisa = $total;
        $aktif = array_values(array_filter($kunci, fn ($k) => $cap[$k] > 0 && $w[$k] > 0));

        while ($sisa > 0 && $aktif !== []) {
            $sumW = 0;
            foreach ($aktif as $k) {
                $sumW += $w[$k];
            }

            $tambah = [];
            $pecahan = [];
            $dibagi = 0;
            foreach ($aktif as $k) {
                $bagian = intdiv($sisa * $w[$k], $sumW);
                $bagian = min($bagian, $cap[$k] - $hasil[$k]);
                $tambah[$k] = $bagian;
                $pecahan[$k] = ($sisa * $w[$k]) % $sumW;
                $dibagi += $bagian;
            }
            foreach ($tambah as $k => $n) {
                $hasil[$k] += $n;
            }
            $sisa -= $dibagi;

            // Sisa (< jumlah strata aktif) dibagikan satu per satu ke pecahan terbesar.
            if ($sisa > 0) {
                $urut = $aktif;
                $posisi = array_flip($aktif);
                usort($urut, fn ($a, $b) => [$pecahan[$b], $posisi[$a]] <=> [$pecahan[$a], $posisi[$b]]);
                foreach ($urut as $k) {
                    if ($sisa <= 0) {
                        break;
                    }
                    if ($hasil[$k] < $cap[$k]) {
                        $hasil[$k]++;
                        $sisa--;
                    }
                }
            }

            $aktif = array_values(array_filter($aktif, fn ($k) => $hasil[$k] < $cap[$k]));
            if ($dibagi === 0 && $sisa > 0 && $aktif === []) {
                break;
            }
        }

        return $hasil;
    }
}

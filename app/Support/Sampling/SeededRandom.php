<?php

namespace App\Support\Sampling;

/**
 * Generator acak deterministik (mulberry32) untuk sampling yang dapat
 * direproduksi dari `seed` yang disimpan di sampling_batch.
 *
 * Sengaja TIDAK memakai mt_rand()/shuffle() bawaan PHP: keduanya bergantung
 * pada state global dan implementasi versi PHP, sehingga hasil bisa berbeda
 * antar server. Algoritma di sini murni aritmatika integer 32-bit dan sama
 * persis dengan mulberry32 standar (JavaScript), jadi hasilnya stabil lintas
 * versi PHP dan bisa diverifikasi di bahasa lain.
 *
 * fork($label) membuat aliran acak TERPISAH yang diturunkan dari seed asli +
 * label (bukan dari posisi aliran induk). Dengan begitu pemilihan satu strata
 * tidak berubah ketika strata lain berubah ukurannya.
 */
final class SeededRandom
{
    private int $state;

    public function __construct(private readonly int $seed, private readonly string $label = '')
    {
        $dasar = ($seed ^ ($seed >> 32)) & 0xFFFFFFFF;
        $this->state = ($dasar ^ crc32($label)) & 0xFFFFFFFF;
    }

    public function fork(string $label): self
    {
        return new self($this->seed, $this->label.'/'.$label);
    }

    /** Bilangan bulat 32-bit tak bertanda (0 .. 2^32-1) berikutnya. */
    public function next32(): int
    {
        $this->state = ($this->state + 0x6D2B79F5) & 0xFFFFFFFF;
        $a = $this->state;
        $t = self::imul($a ^ ($a >> 15), $a | 1);
        $t = (($t + self::imul($t ^ ($t >> 7), $t | 61)) & 0xFFFFFFFF) ^ $t;

        return ($t ^ ($t >> 14)) & 0xFFFFFFFF;
    }

    /** Pecahan [0, 1). */
    public function nextFloat(): float
    {
        return $this->next32() / 4294967296;
    }

    /** Bilangan bulat 0 .. $n-1. */
    public function nextInt(int $n): int
    {
        if ($n <= 0) {
            throw new \InvalidArgumentException('Batas harus > 0');
        }

        return (int) floor($this->nextFloat() * $n);
    }

    /**
     * Acak urutan (Fisher–Yates). Mengembalikan array baru ber-indeks ulang;
     * input tidak diubah.
     *
     * @template T
     * @param  array<int,T>  $daftar
     * @return array<int,T>
     */
    public function shuffle(array $daftar): array
    {
        $a = array_values($daftar);
        for ($i = count($a) - 1; $i > 0; $i--) {
            $j = $this->nextInt($i + 1);
            [$a[$i], $a[$j]] = [$a[$j], $a[$i]];
        }

        return $a;
    }

    /** Perkalian 32-bit tak bertanda tanpa overflow ke float (setara Math.imul(...)>>>0). */
    private static function imul(int $x, int $y): int
    {
        return (($x & 0xFFFF) * $y + (((($x >> 16) & 0xFFFF) * $y & 0xFFFF) << 16)) & 0xFFFFFFFF;
    }
}

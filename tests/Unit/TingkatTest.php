<?php

namespace Tests\Unit;

use App\Support\Penilaian\Tingkat;
use PHPUnit\Framework\TestCase;

/**
 * Aturan klasifikasi USULAN tingkat keparahan (paket dashboard v4). Memakai berkas ambang asli
 * (config/ambang_tingkat.json) supaya tes ikut gagal bila ambang berubah tanpa disengaja.
 */
class TingkatTest extends TestCase
{
    protected function setUp(): void
    {
        Tingkat::pakaiAmbang(json_decode(file_get_contents(__DIR__.'/../../config/ambang_tingkat.json'), true));
    }

    protected function tearDown(): void
    {
        Tingkat::pakaiAmbang(null);
    }

    /** @dataProvider kasus */
    public function test_kelas(string $jenis, array $ev, ?string $tingkat, ?string $rinci = null, bool $tahan = false): void
    {
        $h = Tingkat::hitung($jenis, $ev);
        $this->assertSame($tingkat, $h['tingkat']);
        $this->assertSame($rinci, $h['tingkat_rinci']);
        $this->assertSame($tahan, $h['tahan_prioritas']);
        $this->assertSame('usulan', $h['sumber_ambang']);
    }

    public static function kasus(): array
    {
        return [
            'overlap berat (persen)' => ['overlap_gap', ['persen_overlap' => 60, 'luas_overlap_m2' => 20], 'berat'],
            'overlap berat (luas)' => ['overlap_gap', ['persen_overlap' => 10, 'luas_overlap_m2' => 100], 'berat'],
            'overlap ringan' => ['overlap_gap', ['persen_overlap' => 5, 'luas_overlap_m2' => 9.9], 'ringan'],
            'overlap sedang' => ['overlap_gap', ['persen_overlap' => 20, 'luas_overlap_m2' => 30], 'sedang'],
            'overlap_gap tanpa metrik' => ['overlap_gap', [], null, 'tidak_terhitung'],
            'gap berat' => ['overlap_gap', ['lebar_gap_m' => 5.1], 'berat'],
            'gap ringan' => ['overlap_gap', ['lebar_gap_m' => 0.5, 'luas_gap_m2' => 2], 'ringan'],
            'shift berat' => ['shift', ['pergeseran_m' => 5.01], 'berat'],
            'shift batas 5 m = sedang' => ['shift', ['pergeseran_m' => 5], 'sedang'],
            'shift batas 0,5 m = ringan' => ['shift', ['pergeseran_m' => 0.5], 'ringan'],
            'shift tanpa metrik' => ['shift', [], null, 'tidak_terhitung'],
            'luas_su berat' => ['luas_su', ['luaspeta_m2' => 100, 'selisih_m2' => -30], 'berat'],      // T=5, rasio 6
            'luas_su sedang' => ['luas_su', ['luaspeta_m2' => 100, 'selisih_m2' => 15], 'sedang'],     // rasio 3
            'luas_su ringan' => ['luas_su', ['luaspeta_m2' => 100, 'selisih_m2' => 10], 'ringan'],     // rasio 2
            'luas_su luas peta 0' => ['luas_su', ['luaspeta_m2' => 0, 'selisih_m2' => 1], null, 'tidak_terhitung'],
            'luas tidak wajar kecil: berat + tertahan' => ['luas_tidak_wajar', ['luaspeta_m2' => 3], 'berat', 'berat_kecil', true],
            'luas tidak wajar besar' => ['luas_tidak_wajar', ['luaspeta_m2' => 5000], 'berat', 'berat_besar'],
            'luas tidak wajar 10-<60 sedang' => ['luas_tidak_wajar', ['luaspeta_m2' => 30], 'sedang'],
            'luas tidak wajar 60-<1000 ringan' => ['luas_tidak_wajar', ['luaspeta_m2' => 500], 'ringan'],
            'luas tidak wajar 1000-<5000 sedang' => ['luas_tidak_wajar', ['luaspeta_m2' => 2000], 'sedang'],
            'non_bidang luas besar' => ['non_bidang', ['luas_geom_m2' => 1000, 'penggunaan' => 'tanah perumahan'], 'berat'],
            'non_bidang non-permukiman' => ['non_bidang', ['luas_geom_m2' => 50, 'penggunaan' => 'Sawah'], 'berat'],
            'non_bidang ringan' => ['non_bidang', ['luas_geom_m2' => 5, 'penggunaan' => 'kosong'], 'ringan'],
            'non_bidang sedang' => ['non_bidang', ['luas_geom_m2' => 200, 'penggunaan' => 'kosong'], 'sedang'],
            'potong_tahu permukiman: ringan tertahan' => ['potong_tahu', ['penggunaan' => 'Tanah Perumahan'], 'ringan', 'ringan_perlu_konteks', true],
            'potong_tahu pola kavling 66 m2 / 5 vertex' => ['potong_tahu', ['luas_geom_m2' => 66, 'jumlah_vertex' => 5], 'ringan', 'ringan_perlu_konteks', true],
            'potong_tahu non-permukiman' => ['potong_tahu', ['penggunaan' => 'sawah'], 'berat'],
            'potong_tahu penggunaan kosong' => ['potong_tahu', ['penggunaan' => 'kosong', 'luas_geom_m2' => 400, 'jumlah_vertex' => 8], 'sedang'],
            'luar_adm tidak diklasifikasi' => ['luar_adm', [], 'tidak_diklasifikasi'],
        ];
    }

    public function test_luar_adm_membawa_keterangan_standar(): void
    {
        $this->assertSame('Lakukan penyesuaian dengan batas administrasi termutakhir', Tingkat::hitung('luar_adm')['keterangan_tingkat']);
    }

    public function test_saringan_dan_kunci(): void
    {
        $tahan = Tingkat::hitung('luas_tidak_wajar', ['luaspeta_m2' => 3]);
        $tt = Tingkat::hitung('shift', []);
        $this->assertTrue(Tingkat::cocok($tahan, 'tertahan'));
        $this->assertTrue(Tingkat::cocok($tahan, 'berat'));
        $this->assertFalse(Tingkat::cocok($tahan, 'ringan'));
        $this->assertTrue(Tingkat::cocok($tt, 'tidak_terhitung'));
        $this->assertFalse(Tingkat::cocok($tt, 'tidak_diklasifikasi'));
        $this->assertTrue(Tingkat::cocok($tt, null));
        $this->assertSame('tidak_terhitung', Tingkat::kunci($tt));
        $this->assertSame('berat', Tingkat::kunci($tahan));
    }
}

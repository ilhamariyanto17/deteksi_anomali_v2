<?php

namespace App\Support\Penilaian;

/**
 * Klasifikasi USULAN tingkat keparahan anomali (berat / sedang / ringan) untuk modul Penilaian Ahli Kantah.
 *
 * Bukan ketentuan ATR/BPN: seluruh ambang ada di satu berkas `config/ambang_tingkat.json` (jangan ditanam di
 * kode). Port setia dari `shared/tingkat.js` paket dashboard v4; kedua sisi harus memberi hasil yang sama.
 *
 * Tidak sama dengan kolom `shp_features.tingkat_keparahan` (rendah|sedang|tinggi) milik halaman Anomali/Peta:
 * itu klasifikasi dari impor SHP, sedangkan ini hanya untuk meninjau klaim sampel penilaian dan TIDAK mengubah
 * geometri maupun data apa pun.
 *
 * Bila metrik tidak dapat dihitung, hasilnya `tidak_terhitung` (bukan kelas keparahan).
 */
final class Tingkat
{
    public const LABEL = [
        'berat' => 'Berat',
        'sedang' => 'Sedang',
        'ringan' => 'Ringan',
        'tidak_diklasifikasi' => 'Tidak diklasifikasi',
        'tidak_terhitung' => 'Tidak terhitung',
    ];

    /** Nilai saringan yang sah untuk query `tingkat` (termasuk "tertahan"). */
    public const SARINGAN = ['berat', 'sedang', 'ringan', 'tidak_diklasifikasi', 'tidak_terhitung', 'tertahan'];

    private const PERUMAHAN = ['tanah perumahan', 'tanah perkampungan', 'rumah tinggal', 'permukiman', 'perkampungan'];
    private const NON_PERMUKIMAN = '/sawah|hutan|sungai|kebun|danau|rawa|perairan|non-urban|unsur geografis/u';

    private static ?array $cfg = null;

    /** Berkas ambang (dibaca sekali per proses). */
    public static function ambang(): array
    {
        return self::$cfg ??= json_decode((string) file_get_contents(config_path('ambang_tingkat.json')), true, 512, JSON_THROW_ON_ERROR);
    }

    public static function versi(): string
    {
        return (string) (self::ambang()['versi'] ?? 'tanpa-versi');
    }

    /** Hanya untuk pengujian: paksa berkas ambang lain (null = baca ulang dari config). */
    public static function pakaiAmbang(?array $cfg): void
    {
        self::$cfg = $cfg;
    }

    public static function label(?string $tingkat, ?string $rinci = null): string
    {
        if ($rinci === 'tidak_terhitung' || $tingkat === 'tidak_terhitung') {
            return self::LABEL['tidak_terhitung'];
        }

        return self::LABEL[$tingkat ?? ''] ?? '—';
    }

    /**
     * @param  array<string,mixed>  $ev  metrik mentah (kunci seperti pada tingkat.js: persen_overlap, luas_overlap_m2,
     *                                   pergeseran_m, luaspeta_m2, selisih_m2, luas_geom_m2, penggunaan, jumlah_vertex, ...)
     * @return array{tingkat:?string,tingkat_label:string,tingkat_rinci:?string,tahan_prioritas:bool,keterangan_tingkat:?string,metrik_ringkas:?string,ambang_versi:string,sumber_ambang:string}
     */
    public static function hitung(string $jenis, array $ev = [], ?array $cfg = null): array
    {
        $cfg ??= self::ambang();

        if ($jenis === 'luar_adm') {
            return self::hasil($cfg, 'tidak_diklasifikasi', [
                'keterangan_tingkat' => $cfg['luar_adm']['keterangan_standar'] ?? 'Lakukan penyesuaian dengan batas administrasi termutakhir',
            ]);
        }

        if (in_array($jenis, ['overlap_gap', 'overlap', 'gap'], true)) {
            $po = self::num($ev['persen_overlap'] ?? $ev['persen_overlap_pakai'] ?? null);
            $lo = self::num($ev['luas_overlap_m2'] ?? $ev['luas_overlap_pakai_m2'] ?? null);
            $lg = self::num($ev['lebar_gap_m'] ?? $ev['lebar_celah_min_m'] ?? null);
            $ag = self::num($ev['luas_gap_m2'] ?? null);
            $sebagaiOverlap = $jenis === 'overlap' || $po !== null || $lo !== null;
            if ($sebagaiOverlap && ($po !== null || $lo !== null)) {
                $ringkas = 'tumpang '.self::tampil($po).'% · '.self::tampil($lo).' m²';
                if (($po !== null && $po > self::p($cfg, 'overlap', 'persen_overlap_berat', 50)) || ($lo !== null && $lo >= self::p($cfg, 'overlap', 'luas_overlap_berat_m2', 100))) {
                    return self::hasil($cfg, 'berat', ['metrik_ringkas' => $ringkas]);
                }
                if ($po !== null && $lo !== null && $po <= self::p($cfg, 'overlap', 'persen_overlap_ringan', 5) && $lo < self::p($cfg, 'overlap', 'luas_overlap_ringan_m2', 10)) {
                    return self::hasil($cfg, 'ringan', ['metrik_ringkas' => $ringkas]);
                }

                return self::hasil($cfg, 'sedang', ['metrik_ringkas' => $ringkas]);
            }
            if ($lg !== null || $ag !== null) {
                $ringkas = 'celah '.self::tampil($lg).' m';
                if (($lg !== null && $lg > self::p($cfg, 'gap', 'lebar_gap_berat_m', 5)) || ($ag !== null && $ag >= self::p($cfg, 'gap', 'luas_gap_berat_m2', 100))) {
                    return self::hasil($cfg, 'berat', ['metrik_ringkas' => $ringkas]);
                }
                if ($lg !== null && $lg <= self::p($cfg, 'gap', 'lebar_gap_ringan_m', 0.5) && ($ag === null || $ag < self::p($cfg, 'gap', 'luas_gap_ringan_m2', 10))) {
                    return self::hasil($cfg, 'ringan', ['metrik_ringkas' => $ringkas]);
                }

                return self::hasil($cfg, 'sedang', ['metrik_ringkas' => $ringkas]);
            }

            return self::tidakTerhitung($cfg);
        }

        if ($jenis === 'shift') {
            $g = self::num($ev['pergeseran_m'] ?? $ev['jarak_geser_proksi_m'] ?? null);
            $ket = 'Metrik pergeseran adalah proksi, bukan vektor ke ortofoto.';
            if ($g === null) {
                return self::tidakTerhitung($cfg, $ket);
            }
            $t = $g > self::p($cfg, 'shift', 'geser_berat_m', 5) ? 'berat' : ($g <= self::p($cfg, 'shift', 'geser_ringan_m', 0.5) ? 'ringan' : 'sedang');

            return self::hasil($cfg, $t, ['metrik_ringkas' => 'geser '.self::tampil($g).' m (proksi)', 'keterangan_tingkat' => $ket]);
        }

        if ($jenis === 'luas_su') {
            $L = self::num($ev['luaspeta_m2'] ?? null);
            $dlt = self::num($ev['selisih_m2'] ?? null);
            if ($L === null || $L <= 0 || $dlt === null) {
                return self::tidakTerhitung($cfg);
            }
            $T = 0.5 * sqrt($L);
            $rasio = abs($dlt) / $T;
            $t = $rasio > self::p($cfg, 'luas_su', 'rasio_berat_T', 5) ? 'berat' : ($rasio <= self::p($cfg, 'luas_su', 'rasio_ringan_T', 2) ? 'ringan' : 'sedang');

            return self::hasil($cfg, $t, ['metrik_ringkas' => '|Δ|/T = '.number_format($rasio, 1, '.', '').' (T='.number_format($T, 1, '.', '').' m²)']);
        }

        if ($jenis === 'luas_tidak_wajar') {
            $L = self::num($ev['luaspeta_m2'] ?? $ev['luas_geom_m2'] ?? null);
            if ($L === null) {
                return self::tidakTerhitung($cfg);
            }
            if ($L < self::p($cfg, 'luas_tidak_wajar', 'luas_kecil_ekstrem_m2', 10)) {
                return self::hasil($cfg, 'berat', ['tingkat_rinci' => 'berat_kecil', 'tahan_prioritas' => true, 'metrik_ringkas' => 'luas peta '.self::tampil($L).' m²', 'keterangan_tingkat' => 'Tidak diutamakan otomatis sebelum keputusan Kantah.']);
            }
            if ($L >= self::p($cfg, 'luas_tidak_wajar', 'luas_besar_ekstrem_m2', 5000)) {
                return self::hasil($cfg, 'berat', ['tingkat_rinci' => 'berat_besar', 'metrik_ringkas' => 'luas peta '.self::tampil($L).' m²']);
            }
            $bawah = self::p($cfg, 'luas_tidak_wajar', 'luas_sedang_bawah_m2', 60);
            $atas = self::p($cfg, 'luas_tidak_wajar', 'luas_sedang_atas_m2', 1000);
            $t = ($L < $bawah || $L >= $atas) ? 'sedang' : 'ringan';

            return self::hasil($cfg, $t, ['metrik_ringkas' => 'luas peta '.self::tampil($L).' m²']);
        }

        if ($jenis === 'non_bidang') {
            $L = self::num($ev['luas_geom_m2'] ?? $ev['luaspeta_m2'] ?? null);
            $asli = (string) ($ev['penggunaan'] ?? $ev['tutupan'] ?? '');
            $peng = mb_strtolower(trim($asli));
            $non = $peng !== '' && (preg_match(self::NON_PERMUKIMAN, $peng) === 1
                || (! in_array($peng, self::PERUMAHAN, true) && $peng !== 'kosong' && $peng !== 'tidak terisi'));
            if ($L === null && $peng === '') {
                return self::tidakTerhitung($cfg);
            }
            $t = 'sedang';
            if (($L !== null && $L >= self::p($cfg, 'non_bidang', 'luas_berat_m2', 1000)) || $non) {
                $t = 'berat';
            } elseif ($L !== null && $L < self::p($cfg, 'non_bidang', 'luas_ringan_m2', 10)) {
                $t = 'ringan';
            }

            return self::hasil($cfg, $t, ['metrik_ringkas' => 'luas '.self::tampil($L).' m² · '.($asli !== '' ? $asli : '—')]);
        }

        if ($jenis === 'potong_tahu') {
            $asli = (string) ($ev['penggunaan'] ?? '');
            $peng = mb_strtolower(trim($asli));
            $L = self::num($ev['luas_geom_m2'] ?? $ev['luaspeta_m2'] ?? null);
            $v = self::num($ev['jumlah_vertex'] ?? null);
            $kavling = $L !== null && abs($L - self::p($cfg, 'potong_tahu', 'luas_kavling_m2', 66)) <= 3
                && $v !== null && (int) $v === (int) self::p($cfg, 'potong_tahu', 'vertex_kavling', 5);
            if (in_array($peng, self::PERUMAHAN, true) || $kavling) {
                return self::hasil($cfg, 'ringan', ['tingkat_rinci' => 'ringan_perlu_konteks', 'tahan_prioritas' => true,
                    'metrik_ringkas' => $asli !== '' ? $asli : 'lebar '.self::tampil(self::num($ev['lebar_m'] ?? null)).' m',
                    'keterangan_tingkat' => 'Tidak diutamakan otomatis sebelum keputusan Kantah.']);
            }
            if ($peng !== '' && ! in_array($peng, self::PERUMAHAN, true) && $peng !== 'kosong') {
                return self::hasil($cfg, 'berat', ['metrik_ringkas' => $asli]);
            }

            return self::hasil($cfg, 'sedang', ['metrik_ringkas' => $asli !== '' ? $asli : 'lebar '.self::tampil(self::num($ev['lebar_m'] ?? null)).' m']);
        }

        return self::tidakTerhitung($cfg);
    }

    /**
     * Penjelasan manusiawi MENGAPA hasil `hitung` berkelas Berat/Sedang/Ringan: nilai ukur bidang ini +
     * batas yang dipakai (dibaca dari berkas ambang, bukan angka tanam). Hanya teks; tidak mengubah data.
     *
     * @param  array<string,mixed>  $h  hasil `hitung`
     */
    public static function alasan(string $jenis, array $h, ?array $cfg = null): string
    {
        $cfg ??= self::ambang();
        $t = $h['tingkat'] ?? null;
        $ukur = $h['metrik_ringkas'] ?? null;
        $rinci = $h['tingkat_rinci'] ?? null;
        $n = fn (string $j, string $k, float|int $c) => self::tampil((float) self::p($cfg, $j, $k, $c));
        $sbg = $ukur !== null ? "Nilai bidang ini: {$ukur}. " : '';

        if ($jenis === 'luar_adm') {
            return 'Bidang berada di luar batas administrasi. Anomali jenis ini tidak diberi tingkat; '
                .($h['keterangan_tingkat'] ?? 'lakukan penyesuaian dengan batas administrasi termutakhir').'.';
        }
        if ($t === null) {
            return match ($jenis) {
                'overlap_gap', 'overlap', 'gap' => 'Tingkat belum bisa dihitung: luas tumpang tindih atau lebar celah bidang ini tidak tersedia di data.',
                'shift' => 'Tingkat belum bisa dihitung: jarak pergeseran bidang tidak tersimpan di aplikasi.',
                default => 'Tingkat belum bisa dihitung karena data ukuran bidang yang diperlukan tidak tersedia.',
            };
        }

        $aturan = match (true) {
            in_array($jenis, ['overlap_gap', 'overlap', 'gap'], true) && str_starts_with((string) $ukur, 'celah') => sprintf(
                'Celah antar bidang: Berat bila lebar > %s m atau luas ≥ %s m²; Ringan bila lebar ≤ %s m dan luas < %s m²; selain itu Sedang.',
                $n('gap', 'lebar_gap_berat_m', 5), $n('gap', 'luas_gap_berat_m2', 100), $n('gap', 'lebar_gap_ringan_m', 0.5), $n('gap', 'luas_gap_ringan_m2', 10)),
            in_array($jenis, ['overlap_gap', 'overlap', 'gap'], true) => sprintf(
                'Tumpang tindih: Berat bila > %s%% dari luas bidang atau ≥ %s m²; Ringan bila ≤ %s%% dan < %s m²; selain itu Sedang.',
                $n('overlap', 'persen_overlap_berat', 50), $n('overlap', 'luas_overlap_berat_m2', 100), $n('overlap', 'persen_overlap_ringan', 5), $n('overlap', 'luas_overlap_ringan_m2', 10)),
            $jenis === 'shift' => sprintf(
                'Pergeseran: Berat bila > %s m; Ringan bila ≤ %s m; selain itu Sedang.',
                $n('shift', 'geser_berat_m', 5), $n('shift', 'geser_ringan_m', 0.5)),
            $jenis === 'luas_su' => sprintf(
                'Selisih luas dibandingkan toleransi T (T = ½√luas): Berat bila selisih > %s×T; Ringan bila ≤ %s×T; selain itu Sedang.',
                $n('luas_su', 'rasio_berat_T', 5), $n('luas_su', 'rasio_ringan_T', 2)),
            $jenis === 'luas_tidak_wajar' => sprintf(
                'Luas bidang: Berat bila < %s m² atau ≥ %s m²; Sedang bila %s–%s m² atau %s–%s m²; Ringan bila %s–%s m².',
                $n('luas_tidak_wajar', 'luas_kecil_ekstrem_m2', 10), $n('luas_tidak_wajar', 'luas_besar_ekstrem_m2', 5000),
                $n('luas_tidak_wajar', 'luas_kecil_ekstrem_m2', 10), $n('luas_tidak_wajar', 'luas_sedang_bawah_m2', 60),
                $n('luas_tidak_wajar', 'luas_sedang_atas_m2', 1000), $n('luas_tidak_wajar', 'luas_besar_ekstrem_m2', 5000),
                $n('luas_tidak_wajar', 'luas_sedang_bawah_m2', 60), $n('luas_tidak_wajar', 'luas_sedang_atas_m2', 1000)),
            $jenis === 'non_bidang' => sprintf(
                'Non-bidang: Berat bila luas ≥ %s m² atau penggunaannya non-permukiman (sawah, hutan, sungai, dll.); Ringan bila luas < %s m²; selain itu Sedang.',
                $n('non_bidang', 'luas_berat_m2', 1000), $n('non_bidang', 'luas_ringan_m2', 10)),
            $jenis === 'potong_tahu' => 'Bentuk seragam (potong tahu): Berat bila penggunaannya non-permukiman; Ringan bila permukiman/perkampungan atau berpola kavling '
                .$n('potong_tahu', 'luas_kavling_m2', 66).' m² dengan '.$n('potong_tahu', 'vertex_kavling', 5).' titik sudut; selain itu Sedang.',
            default => '',
        };

        $akhir = match ($rinci) {
            'berat_kecil' => ' Ukuran sangat kecil belum tentu salah, jadi tidak otomatis diprioritaskan sebelum keputusan Kantah.',
            'ringan_perlu_konteks' => ' Perlu dicek bersama konteks penggunaan lahan; tidak otomatis diprioritaskan sebelum keputusan Kantah.',
            default => '',
        };

        return trim($sbg.$aturan.$akhir);
    }

    /** Apakah satu baris (hasil `hitung`) cocok dengan saringan tingkat? */
    public static function cocok(array $baris, ?string $saringan): bool
    {
        if ($saringan === null || $saringan === '') {
            return true;
        }
        if ($saringan === 'tertahan') {
            return ! empty($baris['tahan_prioritas']);
        }
        if ($saringan === 'tidak_terhitung') {
            return ($baris['tingkat_rinci'] ?? null) === 'tidak_terhitung';
        }
        if ($saringan === 'tidak_diklasifikasi') {
            return ($baris['tingkat'] ?? null) === 'tidak_diklasifikasi';
        }

        return ($baris['tingkat'] ?? null) === $saringan;
    }

    /** Kunci pengelompokan untuk rekap per tingkat. */
    public static function kunci(array $baris): string
    {
        if (($baris['tingkat_rinci'] ?? null) === 'tidak_terhitung') {
            return 'tidak_terhitung';
        }

        return $baris['tingkat'] ?? 'tidak_diklasifikasi';
    }

    // ------------------------------------------------------------------ internal

    private static function num(mixed $v): ?float
    {
        if ($v === null || $v === '' || ! is_numeric($v)) {
            return null;
        }
        $n = (float) $v;

        return is_finite($n) ? $n : null;
    }

    private static function tampil(?float $v): string
    {
        if ($v === null) {
            return '—';
        }

        return rtrim(rtrim(number_format($v, 2, '.', ''), '0'), '.') ?: '0';
    }

    private static function p(array $cfg, string $jenis, string $kunci, float|int $cadangan): float|int
    {
        foreach ($cfg['jenis'][$jenis]['aturan'] ?? [] as $a) {
            foreach ($a['parameter'] ?? [] as $x) {
                if (($x['kunci'] ?? null) === $kunci) {
                    return $x['nilai'];
                }
            }
        }

        return $cadangan;
    }

    private static function tidakTerhitung(array $cfg, ?string $ket = null): array
    {
        return self::hasil($cfg, 'tidak_terhitung', ['tingkat_rinci' => 'tidak_terhitung', 'keterangan_tingkat' => $ket]);
    }

    private static function hasil(array $cfg, string $tingkat, array $extra = []): array
    {
        $tt = $tingkat === 'tidak_terhitung';

        return [
            'tingkat' => $tt ? null : $tingkat,
            'tingkat_label' => self::label($tt ? 'tidak_terhitung' : $tingkat, $extra['tingkat_rinci'] ?? null),
            'tingkat_rinci' => $extra['tingkat_rinci'] ?? null,
            'tahan_prioritas' => (bool) ($extra['tahan_prioritas'] ?? false),
            'keterangan_tingkat' => $extra['keterangan_tingkat'] ?? null,
            'metrik_ringkas' => $extra['metrik_ringkas'] ?? null,
            'ambang_versi' => (string) ($cfg['versi'] ?? 'tanpa-versi'),
            'sumber_ambang' => 'usulan',
        ];
    }
}

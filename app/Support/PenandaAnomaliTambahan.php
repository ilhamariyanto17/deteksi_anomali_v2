<?php

namespace App\Support;

use Illuminate\Support\Facades\DB;
use InvalidArgumentException;

/**
 * Menandai tiga jenis anomali yang muncul dari membandingkan ANTAR-BARIS atau
 * dari pemeriksaan geometri (bukan dari atribut SHP):
 *
 *   nib_duplikat       NIB (dipangkas spasi, tidak kosong) sama dengan baris lain
 *                      di dataset yang sama.
 *   geometri_duplikat  Bentuk geometri identik (setelah ST_Normalize, jadi urutan
 *                      titik/awal ring tidak berpengaruh) dengan baris lain di
 *                      dataset yang sama.
 *   geometri_invalid   ST_IsValid(geom) = false (self-intersection, ring tidak
 *                      tertutup, dst).
 *
 * Cakupan duplikat = SATU DATASET, sama seperti PenandaIdDuplikat.
 * Idempoten: aman dijalankan berulang. Baris yang tidak lagi bermasalah dilepas
 * tandanya; bila tidak ada jenis anomali lain => kembali 'sehat'/'tidak_ada'.
 *
 * Dipanggil dari ShpImportService::proses() (dalam transaksi impor) dan dari
 * `php artisan anomali:hitung-ulang`.
 */
class PenandaAnomaliTambahan
{
    /**
     * kode => kolom boolean & tingkat keparahan MINIMAL (rendah|sedang|tinggi).
     * Tingkat perlu dikonfirmasi ke pemilik proses bisnis; ubah di sini.
     */
    public const DEFINISI = [
        'nib_duplikat' => ['kolom' => 'anomali_nib_duplikat', 'tingkat' => 'sedang'],
        'geometri_duplikat' => ['kolom' => 'anomali_geometri_duplikat', 'tingkat' => 'sedang'],
        'geometri_invalid' => ['kolom' => 'anomali_geometri_invalid', 'tingkat' => 'tinggi'],
    ];

    private const URUTAN_TINGKAT = ['tidak_ada' => 0, 'rendah' => 1, 'sedang' => 2, 'tinggi' => 3];

    /** Nama kolom boolean ketiga jenis ini (untuk select di command). */
    public static function kolomFlag(): array
    {
        return array_column(self::DEFINISI, 'kolom');
    }

    /**
     * Tandai/lepas ketiga jenis sekaligus untuk satu dataset.
     *
     * @return array<string, array{ditandai:int, dilepas:int}> hasil per kode
     */
    public static function tandaiSemua(string $tabel, int $datasetId): array
    {
        $hasil = [];
        foreach (array_keys(self::DEFINISI) as $kode) {
            $hasil[$kode] = self::tandai($tabel, $datasetId, $kode);
        }

        return $hasil;
    }

    /**
     * @param  string  $tabel  'shp_features', 'shp_features_validasi' atau 'shp_persil_cleansing'
     * @return array{ditandai:int, dilepas:int}
     */
    public static function tandai(string $tabel, int $datasetId, string $kode): array
    {
        if (! in_array($tabel, RingkasanBeranda::TABEL_FITUR, true)) {
            throw new InvalidArgumentException("Tabel fitur tidak dikenal: {$tabel}");
        }
        if (! isset(self::DEFINISI[$kode])) {
            throw new InvalidArgumentException("Kode anomali tidak dikenal: {$kode}");
        }

        $ds = (int) $datasetId;
        $kolom = self::DEFINISI[$kode]['kolom'];
        $minimal = self::DEFINISI[$kode]['tingkat'];
        $jsonKode = '\'["'.$kode.'"]\'::jsonb';
        $jenisSekarang = "COALESCE(f.jenis_anomali::jsonb, '[]'::jsonb)";
        $bermasalah = self::sqlIdBermasalah($kode, $tabel, $ds);

        // Naikkan ke tingkat minimal, jangan turunkan.
        $tingkatCase = $minimal === 'tinggi'
            ? "'tinggi'"
            : "CASE WHEN f.tingkat_keparahan = 'tinggi' THEN 'tinggi' ELSE '{$minimal}' END";

        return DB::transaction(function () use ($tabel, $ds, $kode, $kolom, $jsonKode, $jenisSekarang, $bermasalah, $tingkatCase) {
            // 1) Tandai baris bermasalah (baru, atau yang tandanya belum lengkap).
            $ditandai = DB::affectingStatement(
                "UPDATE {$tabel} f SET "
                ."{$kolom} = true, "
                ."status_anomali = 'anomali', "
                ."tingkat_keparahan = {$tingkatCase}, "
                ."jenis_anomali = CASE WHEN {$jenisSekarang} @> {$jsonKode} "
                .'THEN f.jenis_anomali '
                ."ELSE ({$jenisSekarang} || {$jsonKode})::json END "
                ."WHERE f.dataset_id = {$ds} "
                ."AND f.id IN ({$bermasalah}) "
                ."AND (f.{$kolom} IS NOT TRUE OR NOT ({$jenisSekarang} @> {$jsonKode}))"
            );

            // 2) Lepas tanda dari baris yang sudah tidak bermasalah.
            $dilepas = DB::affectingStatement(
                'WITH stale AS ( '
                .'SELECT f.id, '
                .'(SELECT COALESCE(jsonb_agg(e), \'[]\'::jsonb) '
                ."FROM jsonb_array_elements({$jenisSekarang}) AS t(e) "
                ."WHERE e <> '\"{$kode}\"'::jsonb) AS sisa "
                ."FROM {$tabel} f "
                ."WHERE f.dataset_id = {$ds} AND f.{$kolom} = true "
                ."AND NOT EXISTS (SELECT 1 FROM ({$bermasalah}) b WHERE b.id = f.id) "
                .') '
                ."UPDATE {$tabel} f SET "
                ."{$kolom} = false, "
                ."jenis_anomali = NULLIF(s.sisa, '[]'::jsonb)::json, "
                ."status_anomali = CASE WHEN s.sisa = '[]'::jsonb THEN 'sehat' ELSE f.status_anomali END, "
                ."tingkat_keparahan = CASE WHEN s.sisa = '[]'::jsonb THEN 'tidak_ada' ELSE f.tingkat_keparahan END "
                .'FROM stale s WHERE f.id = s.id'
            );

            return ['ditandai' => $ditandai, 'dilepas' => $dilepas];
        });
    }

    /**
     * Subquery yang mengembalikan kolom `id` baris-baris bermasalah di satu dataset.
     * Tidak ada input pengguna di sini: $tabel & $kode divalidasi, $ds di-cast int.
     */
    private static function sqlIdBermasalah(string $kode, string $tabel, int $ds): string
    {
        return match ($kode) {
            'nib_duplikat' => 'SELECT d.id FROM ('
                .'SELECT id, COUNT(*) OVER (PARTITION BY btrim(nib::text)) AS n '
                ."FROM {$tabel} WHERE dataset_id = {$ds} AND nib IS NOT NULL AND btrim(nib::text) <> ''"
                .') d WHERE d.n > 1',

            'geometri_duplikat' => 'SELECT d.id FROM ('
                .'SELECT id, COUNT(*) OVER (PARTITION BY md5(ST_AsBinary(ST_Normalize(geom)))) AS n '
                ."FROM {$tabel} WHERE dataset_id = {$ds} AND geom IS NOT NULL AND NOT ST_IsEmpty(geom)"
                .') d WHERE d.n > 1',

            'geometri_invalid' => "SELECT id FROM {$tabel} "
                ."WHERE dataset_id = {$ds} AND geom IS NOT NULL AND NOT ST_IsValid(geom)",
        };
    }

    /**
     * Kode (dari tiga jenis ini) yang flag-nya aktif pada satu baris/model.
     *
     * @return list<string>
     */
    public static function kodeAktif(object $baris): array
    {
        $aktif = [];
        foreach (self::DEFINISI as $kode => $def) {
            if ($baris->{$def['kolom']}) {
                $aktif[] = $kode;
            }
        }

        return $aktif;
    }

    /**
     * Versi per-baris (PHP) dari aturan yang sama — dipakai anomali:hitung-ulang
     * yang menghitung ulang dari atribut mentah dan tidak boleh menghapus tanda
     * yang sudah ada.
     *
     * @param  list<string>  $jenis
     * @param  list<string>  $kodeAktif  hasil kodeAktif()
     * @return array{0:list<string>,1:string,2:string} [jenis, status, tingkat]
     */
    public static function gabungkan(array $jenis, string $status, string $tingkat, array $kodeAktif): array
    {
        if ($kodeAktif === []) {
            return [array_values($jenis), $status, $tingkat];
        }

        foreach ($kodeAktif as $kode) {
            if (! in_array($kode, $jenis, true)) {
                $jenis[] = $kode;
            }
            $minimal = self::DEFINISI[$kode]['tingkat'];
            if ((self::URUTAN_TINGKAT[$tingkat] ?? 0) < self::URUTAN_TINGKAT[$minimal]) {
                $tingkat = $minimal;
            }
        }

        return [array_values($jenis), 'anomali', $tingkat];
    }
}

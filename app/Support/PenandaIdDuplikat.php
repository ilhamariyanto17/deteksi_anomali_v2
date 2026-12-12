<?php

namespace App\Support;

use Illuminate\Support\Facades\DB;
use InvalidArgumentException;

/**
 * Menandai persil ber-ID kembar (shp_id sama) sebagai anomali "id_duplikat".
 *
 * Cakupan duplikat = SATU DATASET (project): dua baris dianggap kembar kalau
 * dataset_id dan shp_id-nya sama (lintas upload di dataset yang sama ikut
 * terhitung). Kalau nanti cakupannya diubah jadi seluruh sistem, hapus
 * kondisi `dataset_id` di dua CTE di bawah.
 *
 * Dipanggil:
 *  - ShpImportService::proses() setelah bidang disimpan (di dalam transaksi);
 *  - `php artisan anomali:hitung-ulang` sebelum menghitung ulang jenis anomali.
 *
 * Idempoten: aman dijalankan berulang untuk dataset yang sama.
 *
 * Aturan tanda:
 *  - baris kembar  : anomali_id_duplikat = true, grup_duplikat = shp_id,
 *                    'id_duplikat' ditambahkan ke jenis_anomali, status_anomali
 *                    jadi 'anomali', tingkat_keparahan minimal TINGKAT_MINIMAL.
 *  - baris yang tidak lagi kembar (mis. pasangannya terhapus): tanda dilepas;
 *    bila tidak ada jenis anomali lain => kembali 'sehat'/'tidak_ada'.
 *    Untuk baris lepas-tanda yang masih punya anomali lain, tingkat_keparahan
 *    dibiarkan apa adanya (bisa sedikit basi) — `anomali:hitung-ulang`
 *    menghitungnya ulang secara persis dari atribut mentah.
 */
class PenandaIdDuplikat
{
    public const KODE = 'id_duplikat';

    /**
     * Tingkat keparahan MINIMAL untuk baris ber-ID kembar (rendah|sedang|tinggi).
     * Perlu dikonfirmasi ke pemilik proses bisnis; ubah di sini kalau berbeda.
     */
    public const TINGKAT_MINIMAL = 'sedang';

    private const URUTAN_TINGKAT = ['tidak_ada' => 0, 'rendah' => 1, 'sedang' => 2, 'tinggi' => 3];

    /**
     * Tandai/lepas tanda ID kembar untuk satu dataset di satu tabel fitur.
     *
     * @param  string  $tabel  'shp_features', 'shp_features_validasi' atau 'shp_persil_cleansing'
     * @return array{ditandai:int, dilepas:int}
     */
    public static function tandai(string $tabel, int $datasetId): array
    {
        if (! in_array($tabel, RingkasanBeranda::TABEL_FITUR, true)) {
            throw new InvalidArgumentException("Tabel fitur tidak dikenal: {$tabel}");
        }

        $ds = (int) $datasetId;
        $kode = self::KODE;
        $jsonKode = '\'["'.$kode.'"]\'::jsonb';
        $jenisSekarang = "COALESCE(f.jenis_anomali::jsonb, '[]'::jsonb)";

        // shp_id yang muncul lebih dari sekali di dataset ini (kosong diabaikan).
        $dup = "SELECT shp_id FROM {$tabel} "
            ."WHERE dataset_id = {$ds} AND shp_id IS NOT NULL AND btrim(shp_id) <> '' "
            .'GROUP BY shp_id HAVING COUNT(*) > 1';

        // Level minimal diterjemahkan ke CASE: naikkan ke minimal, jangan turunkan.
        $minimal = self::TINGKAT_MINIMAL;
        $tingkatCase = "CASE WHEN f.tingkat_keparahan = 'tinggi' THEN 'tinggi' "
            .($minimal === 'tinggi' ? "ELSE 'tinggi' " : ($minimal === 'sedang'
                ? "ELSE 'sedang' "
                : "WHEN f.tingkat_keparahan = 'sedang' THEN 'sedang' ELSE 'rendah' "))
            .'END';

        return DB::transaction(function () use ($tabel, $ds, $dup, $jsonKode, $jenisSekarang, $tingkatCase, $kode) {
            // 1) Tandai baris kembar (baru, atau yang tandanya belum lengkap).
            $ditandai = DB::affectingStatement(
                "UPDATE {$tabel} f SET "
                .'anomali_id_duplikat = true, '
                .'grup_duplikat = f.shp_id, '
                ."status_anomali = 'anomali', "
                ."tingkat_keparahan = {$tingkatCase}, "
                ."jenis_anomali = CASE WHEN {$jenisSekarang} @> {$jsonKode} "
                .'THEN f.jenis_anomali '
                ."ELSE ({$jenisSekarang} || {$jsonKode})::json END "
                ."WHERE f.dataset_id = {$ds} "
                ."AND f.shp_id IN ({$dup}) "
                .'AND (f.anomali_id_duplikat IS NOT TRUE '
                ."OR f.grup_duplikat IS DISTINCT FROM f.shp_id "
                ."OR NOT ({$jenisSekarang} @> {$jsonKode}))"
            );

            // 2) Lepas tanda dari baris yang sudah tidak kembar lagi.
            $dilepas = DB::affectingStatement(
                "WITH stale AS ( "
                .'SELECT f.id, '
                .'(SELECT COALESCE(jsonb_agg(e), \'[]\'::jsonb) '
                ."FROM jsonb_array_elements({$jenisSekarang}) AS t(e) "
                ."WHERE e <> '\"{$kode}\"'::jsonb) AS sisa "
                ."FROM {$tabel} f "
                ."WHERE f.dataset_id = {$ds} AND f.anomali_id_duplikat = true "
                ."AND NOT EXISTS (SELECT 1 FROM ({$dup}) d WHERE d.shp_id = f.shp_id) "
                .') '
                ."UPDATE {$tabel} f SET "
                .'anomali_id_duplikat = false, '
                .'grup_duplikat = NULL, '
                ."jenis_anomali = NULLIF(s.sisa, '[]'::jsonb)::json, "
                ."status_anomali = CASE WHEN s.sisa = '[]'::jsonb THEN 'sehat' ELSE f.status_anomali END, "
                ."tingkat_keparahan = CASE WHEN s.sisa = '[]'::jsonb THEN 'tidak_ada' ELSE f.tingkat_keparahan END "
                .'FROM stale s WHERE f.id = s.id'
            );

            return ['ditandai' => $ditandai, 'dilepas' => $dilepas];
        });
    }

    /**
     * Versi per-baris (PHP) dari aturan yang sama — dipakai anomali:hitung-ulang
     * yang menghitung ulang jenis/status/tingkat dari atribut mentah dan tidak
     * boleh menghapus tanda ID kembar yang sudah ada.
     *
     * @param  list<string>  $jenis
     * @return array{0:list<string>,1:string,2:string} [jenis, status, tingkat]
     */
    public static function gabungkan(array $jenis, string $status, string $tingkat): array
    {
        if (! in_array(self::KODE, $jenis, true)) {
            $jenis[] = self::KODE;
        }

        if ((self::URUTAN_TINGKAT[$tingkat] ?? 0) < self::URUTAN_TINGKAT[self::TINGKAT_MINIMAL]) {
            $tingkat = self::TINGKAT_MINIMAL;
        }

        return [array_values($jenis), 'anomali', $tingkat];
    }
}
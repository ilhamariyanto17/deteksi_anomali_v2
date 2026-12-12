<?php

namespace App\Support;

use Illuminate\Support\Facades\DB;
use InvalidArgumentException;

/**
 * Menandai persil "kembar" sebagai anomali, untuk tiga jenis yang sama-sama
 * lahir dari MEMBANDINGKAN ANTAR-BARIS (bukan dari atribut satu baris):
 *
 *  - id_duplikat       : ID Persil (shp_id) sama
 *  - nib_duplikat      : NIB sama DI KELURAHAN YANG SAMA (kecamatan + kelurahan
 *                        + NIB). NIB sama di kelurahan berbeda itu wajar karena
 *                        basis NIB per kelurahan. NIB kosong/blank DIABAIKAN.
 *  - geometri_duplikat : bentuk geometri sama (lewat hash geometri)
 *
 * Menggantikan PenandaIdDuplikat (tahap 4): logikanya sama, hanya
 * diparametrisasi per jenis lewat JENIS di bawah.
 *
 * Cakupan duplikat = SATU DATASET: dua baris kembar kalau dataset_id dan
 * kuncinya sama (lintas upload di dataset yang sama ikut terhitung). Untuk
 * cakupan seluruh sistem, hapus `d.dataset_id = ...` dan `f.dataset_id = ...`.
 * Khusus nib_duplikat, kuncinya sudah memuat kecamatan + kelurahan, jadi
 * cakupan efektifnya = satu kelurahan di dalam dataset.
 *
 * Dipanggil:
 *  - ShpImportService::proses() setelah bidang disimpan (di dalam transaksi);
 *  - `php artisan anomali:hitung-ulang` sebelum menghitung ulang jenis anomali.
 *
 * Idempoten: aman dijalankan berulang untuk dataset yang sama.
 *
 * Aturan tanda (per jenis):
 *  - baris kembar : kolom flag = true, kolom grup = nilai kunci, kode jenis
 *                   ditambahkan ke jenis_anomali, status_anomali 'anomali',
 *                   tingkat_keparahan minimal TINGKAT_MINIMAL.
 *  - tidak lagi kembar : tanda dilepas; bila tidak ada jenis anomali lain =>
 *                   kembali 'sehat'/'tidak_ada'. Bila masih ada anomali lain,
 *                   tingkat_keparahan dibiarkan (bisa sedikit basi) —
 *                   `anomali:hitung-ulang` menghitungnya ulang secara persis.
 */
class PenandaDuplikat
{
    /**
     * Tingkat keparahan MINIMAL untuk baris kembar (rendah|sedang|tinggi).
     * Perlu dikonfirmasi ke pemilik proses bisnis; ubah di sini kalau berbeda.
     */
    public const TINGKAT_MINIMAL = 'sedang';

    /**
     * Spesifikasi per jenis. `{t}` diganti alias tabel saat query dirakit.
     *  - kunci : ekspresi SQL nilai pembanding; NULL berarti baris TIDAK ikut
     *            dibandingkan (mis. NIB kosong, geometri invalid/kosong).
     *            Untuk nib_duplikat, kunci = "NIB|kecamatan|kelurahan"
     *            (kecamatan/kelurahan di-lowercase + trim, NULL dianggap kosong),
     *            sehingga NIB yang sama di kelurahan berbeda TIDAK dianggap kembar.
     *  - flag  : kolom boolean anomali (nama sama dengan ShpFeature::KOLOM_JENIS_ANOMALI).
     *  - grup  : kolom penanda grup kembar (untuk menghitung PERSIL terdampak).
     */
    public const JENIS = [
        'id_duplikat' => [
            'kunci' => "NULLIF(btrim({t}.shp_id), '')",
            'flag' => 'anomali_id_duplikat',
            'grup' => 'grup_duplikat',
        ],
        'nib_duplikat' => [
            'kunci' => "CASE WHEN NULLIF(btrim({t}.nib), '') IS NULL THEN NULL "
                ."ELSE btrim({t}.nib) || '|' || lower(btrim(COALESCE({t}.kecamatan, ''))) "
                ."|| '|' || lower(btrim(COALESCE({t}.kelurahan, ''))) END",
            'flag' => 'anomali_nib_duplikat',
            'grup' => 'grup_nib',
        ],
        'geometri_duplikat' => [
            'kunci' => '{t}.geom_hash',
            'flag' => 'anomali_geometri_duplikat',
            'grup' => 'grup_geometri',
        ],
    ];

    private const URUTAN_TINGKAT = ['tidak_ada' => 0, 'rendah' => 1, 'sedang' => 2, 'tinggi' => 3];

    /**
     * Tandai/lepas tand semua jenis duplikat untuk satu dataset di satu tabel.
     *
     * @param  string  $tabel  'shp_features', 'shp_features_validasi' atau 'shp_persil_cleansing'
     * @return array{ditandai:int, dilepas:int}  jumlah baris (semua jenis dijumlahkan)
     */
    public static function tandai(string $tabel, int $datasetId): array
    {
        if (! in_array($tabel, RingkasanBeranda::TABEL_FITUR, true)) {
            throw new InvalidArgumentException("Tabel fitur tidak dikenal: {$tabel}");
        }

        $ds = (int) $datasetId;

        return DB::transaction(function () use ($tabel, $ds) {
            self::siapkanHashGeometri($tabel, $ds);

            $ditandai = 0;
            $dilepas = 0;
            foreach (self::JENIS as $kode => $spek) {
                $hasil = self::tandaiSatuJenis($tabel, $ds, $kode, $spek);
                $ditandai += $hasil['ditandai'];
                $dilepas += $hasil['dilepas'];
            }

            return ['ditandai' => $ditandai, 'dilepas' => $dilepas];
        });
    }

    /**
     * Isi geom_hash untuk baris yang belum punya. Hash dihitung dari geometri
     * yang dinormalisasi (urutan titik/ring dibakukan) dan dibulatkan ke grid
     * 1e-7 derajat (~1 cm), jadi dua bentuk yang sama tapi beda urutan titik,
     * atau beda mikro-presisi, tetap dianggap kembar.
     *
     * Geometri INVALID tidak di-hash (hasil normalisasinya tidak bisa
     * diandalkan, dan itu urusan anomali geometri invalid); baris tanpa
     * geometri juga dilewati. Keduanya => geom_hash NULL => tidak dibandingkan.
     */
    private static function siapkanHashGeometri(string $tabel, int $ds): void
    {
        DB::statement(
            "UPDATE {$tabel} SET geom_hash = md5(ST_AsBinary(ST_Normalize(ST_SnapToGrid(geom, 0.0000001)))) "
            ."WHERE dataset_id = {$ds} AND geom IS NOT NULL AND geom_hash IS NULL AND ST_IsValid(geom)"
        );
    }

    /** @return array{ditandai:int, dilepas:int} */
    private static function tandaiSatuJenis(string $tabel, int $ds, string $kode, array $spek): array
    {
        $f = str_replace('{t}', 'f', $spek['kunci']);
        $d = str_replace('{t}', 'd', $spek['kunci']);
        $flag = $spek['flag'];
        $grup = $spek['grup'];

        $jsonKode = '\'["'.$kode.'"]\'::jsonb';
        $jenisSekarang = "COALESCE(f.jenis_anomali::jsonb, '[]'::jsonb)";

        // Nilai kunci yang muncul lebih dari sekali di dataset ini (NULL diabaikan).
        $dup = "SELECT {$d} AS k FROM {$tabel} d "
            ."WHERE d.dataset_id = {$ds} AND {$d} IS NOT NULL "
            ."GROUP BY {$d} HAVING COUNT(*) > 1";

        // Naikkan tingkat ke minimal, jangan pernah menurunkannya.
        $minimal = self::TINGKAT_MINIMAL;
        $tingkatCase = "CASE WHEN f.tingkat_keparahan = 'tinggi' THEN 'tinggi' "
            .($minimal === 'tinggi' ? "ELSE 'tinggi' " : ($minimal === 'sedang'
                ? "ELSE 'sedang' "
                : "WHEN f.tingkat_keparahan = 'sedang' THEN 'sedang' ELSE 'rendah' "))
            .'END';

        // 1) Tandai baris kembar (baru, atau yang tandanya belum lengkap).
        $ditandai = DB::affectingStatement(
            "UPDATE {$tabel} f SET "
            ."{$flag} = true, "
            ."{$grup} = {$f}, "
            ."status_anomali = 'anomali', "
            ."tingkat_keparahan = {$tingkatCase}, "
            ."jenis_anomali = CASE WHEN {$jenisSekarang} @> {$jsonKode} "
            .'THEN f.jenis_anomali '
            ."ELSE ({$jenisSekarang} || {$jsonKode})::json END "
            ."WHERE f.dataset_id = {$ds} "
            ."AND {$f} IN ({$dup}) "
            ."AND (f.{$flag} IS NOT TRUE "
            ."OR f.{$grup} IS DISTINCT FROM {$f} "
            ."OR NOT ({$jenisSekarang} @> {$jsonKode}))"
        );

        // 2) Lepas tanda dari baris yang sudah tidak kembar lagi.
        $dilepas = DB::affectingStatement(
            'WITH stale AS ( '
            .'SELECT f.id, '
            .'(SELECT COALESCE(jsonb_agg(e), \'[]\'::jsonb) '
            ."FROM jsonb_array_elements({$jenisSekarang}) AS t(e) "
            ."WHERE e <> '\"{$kode}\"'::jsonb) AS sisa "
            ."FROM {$tabel} f "
            ."WHERE f.dataset_id = {$ds} AND f.{$flag} = true "
            ."AND NOT EXISTS (SELECT 1 FROM ({$dup}) x WHERE x.k = {$f}) "
            .') '
            ."UPDATE {$tabel} f SET "
            ."{$flag} = false, "
            ."{$grup} = NULL, "
            ."jenis_anomali = NULLIF(s.sisa, '[]'::jsonb)::json, "
            ."status_anomali = CASE WHEN s.sisa = '[]'::jsonb THEN 'sehat' ELSE f.status_anomali END, "
            ."tingkat_keparahan = CASE WHEN s.sisa = '[]'::jsonb THEN 'tidak_ada' ELSE f.tingkat_keparahan END "
            .'FROM stale s WHERE f.id = s.id'
        );

        return ['ditandai' => $ditandai, 'dilepas' => $dilepas];
    }

    /**
     * Versi per-baris (PHP) dari aturan yang sama — dipakai anomali:hitung-ulang
     * yang menghitung ulang jenis/status/tingkat dari atribut mentah dan tidak
     * boleh menghapus tanda duplikat yang sudah ada.
     *
     * @param  list<string>  $jenis
     * @param  list<string>  $kodeDuplikat  kode jenis duplikat yang tandanya aktif pada baris ini
     * @return array{0:list<string>,1:string,2:string} [jenis, status, tingkat]
     */
    public static function gabungkan(array $jenis, string $status, string $tingkat, array $kodeDuplikat): array
    {
        foreach ($kodeDuplikat as $kode) {
            if (! in_array($kode, $jenis, true)) {
                $jenis[] = $kode;
            }
        }

        if ($kodeDuplikat !== []) {
            $status = 'anomali';
            if ((self::URUTAN_TINGKAT[$tingkat] ?? 0) < self::URUTAN_TINGKAT[self::TINGKAT_MINIMAL]) {
                $tingkat = self::TINGKAT_MINIMAL;
            }
        }

        return [array_values($jenis), $status, $tingkat];
    }
}
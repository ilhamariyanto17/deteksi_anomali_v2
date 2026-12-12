<?php

namespace App\Services\Penilaian;

use App\Models\PenugasanPenilaian;
use App\Support\JenisPenilaian;
use App\Support\Penilaian\PenilaianGagal;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

/**
 * Detail satu klaim untuk layar penilaian (GET /api/penilaian/klaim/{id}).
 * Bentuk respons mengikuti mock paket integrasi.
 *
 * Yang SENGAJA tidak ada: skor/confidence model, penanda kontrol/ganda,
 * keputusan penilai lain, dan properti anomali milik bidang tetangga.
 *
 * Yang belum ada datanya di aplikasi ini (dikirim null/kosong, UI sudah
 * menanganinya): `indikasi_ai` (batas hasil AI), `su_url` (scan SU/GU), dan
 * bukti khusus Shift (pergeseran, rotasi, skala).
 *
 * Usulan tingkat keparahan (berat/sedang/ringan) ikut dikirim sebagai `tingkat`, `tingkat_label`, `tingkat_rinci`,
 * `tahan_prioritas`, `keterangan_tingkat`, `metrik_ringkas`, `ambang_versi`. Nilainya sama dengan baris antrian;
 * UI hanya menampilkannya bila "Tampilkan tingkat" menyala.
 *
 * Geometri dan tetangga memakai PostGIS; pada database lain keduanya kosong.
 */
class DetailKlaimService
{
    public function __construct(private TingkatKlaimService $tingkat) {}

    /** Radius pencarian tetangga ≈ 40 m (derajat, SRID 4326). */
    private const RADIUS_TETANGGA = 0.0004;
    private const MAKS_TETANGGA = 40;

    public function detail(PenugasanPenilaian $p): array
    {
        $pg = DB::getDriverName() === 'pgsql';
        $f = DB::table('shp_features as f')
            ->leftJoin('shp_datasets as d', 'd.id', '=', 'f.dataset_id')
            ->leftJoin('kantah as k', 'k.id', '=', 'd.kantah_id')
            ->where('f.id', $p->feature_id)
            ->selectRaw($this->kolom().', k.nama as kantah_nama, k.wilayah as kantah_wilayah'.($pg ? ', ST_AsGeoJSON(f.geom) as geom_json' : ''))
            ->first();
        if (! $f) {
            throw new PenilaianGagal('Bidang sumber klaim ini sudah tidak tersedia (data diimpor ulang).', 410);
        }

        $lain = [];
        foreach (JenisPenilaian::PETA as $kode => [$kolom, , $label]) {
            if ($kode !== $p->jenis && ! empty($f->$kolom)) {
                $lain[] = $label;
            }
        }

        return [
            'id' => $p->kode,
            'nib' => $f->nib,
            'jenis' => $p->jenis,
            'jenis_label' => JenisPenilaian::label($p->jenis),
            'lokasi' => [
                'desa' => $f->kelurahan,
                'kecamatan' => $f->kecamatan,
                'kabkota' => $f->kantah_wilayah ?: $f->kantah_nama,
            ],
            'geometry' => $pg && $f->geom_json ? json_decode($f->geom_json, true) : null,
            'tetangga' => $this->tetangga($pg, $p->feature_id, $f->dataset_id),
            'indikasi_ai' => null,
            'evidence' => $this->bukti($pg, $p->jenis, $p->feature_id, $f),
            'su_url' => null,
            'ada_su' => trim((string) $f->luas_su) !== '',
            'klaim_lain' => $lain,
        ] + $this->tingkatKlaim($p);
    }

    /** Usulan tingkat untuk klaim ini (sumber sama dengan daftar antrian). */
    private function tingkatKlaim(PenugasanPenilaian $p): array
    {
        $k = TingkatKlaimService::kunci((string) $p->feature_id, $p->jenis);

        return $this->tingkat->untukBaris([['feature_id' => (string) $p->feature_id, 'jenis' => $p->jenis]])[$k] ?? [];
    }

    /** Kolom yang dibaca (tanpa `geom` mentah). */
    private function kolom(): string
    {
        $kolom = ['nib', 'kelurahan', 'kecamatan', 'dataset_id', 'luas_tertulis', 'luas_peta', 'luas_su',
            'selisih_luas', 'selisih_persen', 'jumlah_vertex', ...JenisPenilaian::semuaKolom()];

        return implode(', ', array_map(fn ($c) => 'f.'.$c, $kolom));
    }

    /** FeatureCollection tetangga (hanya bentuk + NIB; tanpa status anomali). */
    private function tetangga(bool $pg, string $featureId, $datasetId): array
    {
        $kosong = ['type' => 'FeatureCollection', 'features' => []];
        if (! $pg) {
            return $kosong;
        }
        try {
            $baris = DB::select(
                'SELECT n.nib AS nib, ST_AsGeoJSON(n.geom) AS g
                   FROM shp_features n, shp_features a
                  WHERE a.id = ? AND n.id <> a.id AND n.dataset_id = ?
                    AND a.geom IS NOT NULL AND n.geom IS NOT NULL
                    AND n.geom && ST_Expand(a.geom, ?)
                  ORDER BY n.id LIMIT ?',
                [$featureId, $datasetId, self::RADIUS_TETANGGA, self::MAKS_TETANGGA]
            );
        } catch (\Throwable $e) {
            Log::warning('Gagal memuat tetangga klaim', ['feature' => $featureId, 'error' => $e->getMessage()]);

            return $kosong;
        }

        return ['type' => 'FeatureCollection', 'features' => array_map(fn ($r) => [
            'type' => 'Feature',
            'properties' => ['nib' => $r->nib],
            'geometry' => json_decode($r->g, true),
        ], $baris)];
    }

    /** Panel bukti sesuai jenis; kunci mengikuti LABEL_EVIDENCE di UI paket. Nilai kosong dibuang. */
    private function bukti(bool $pg, string $jenis, string $featureId, object $f): array
    {
        $angka = fn ($v) => $v === null || $v === '' ? null : round((float) $v, 2);
        $ev = [
            'luastertul_m2' => $angka($f->luas_tertulis),
            'luaspeta_m2' => $angka($f->luas_peta),
            'selisih_m2' => $angka($f->selisih_luas),
            'selisih_persen' => $angka($f->selisih_persen),
        ];
        if (trim((string) $f->luas_su) !== '') {
            $ev['luas_su'] = $f->luas_su;
        }
        if ($jenis === 'potong_tahu' && $f->jumlah_vertex !== null) {
            $ev['jumlah_vertex'] = (int) $f->jumlah_vertex;
        }
        if ($jenis === 'overlap_gap' && $pg) {
            $ev += $this->bukti_overlap($featureId);
        }

        return array_filter($ev, fn ($v) => $v !== null);
    }

    /** Total luas irisan dengan bidang lain di dataset yang sama + NIB yang bertampalan (> 0,01 m²). */
    private function bukti_overlap(string $featureId): array
    {
        try {
            $baris = DB::select(
                'SELECT n.nib AS nib,
                        ST_Area(ST_Intersection(ST_MakeValid(a.geom), ST_MakeValid(n.geom))::geography) AS luas
                   FROM shp_features a
                   JOIN shp_features n ON n.dataset_id = a.dataset_id AND n.id <> a.id
                    AND n.geom && a.geom AND ST_Intersects(a.geom, n.geom)
                  WHERE a.id = ?
                  ORDER BY n.id LIMIT 50',
                [$featureId]
            );
        } catch (\Throwable $e) {
            Log::warning('Gagal menghitung overlap klaim', ['feature' => $featureId, 'error' => $e->getMessage()]);

            return [];
        }
        $berarti = array_values(array_filter($baris, fn ($r) => (float) $r->luas > 0.01));
        if ($berarti === []) {
            return [];
        }

        return [
            'luas_overlap_m2' => round(array_sum(array_map(fn ($r) => (float) $r->luas, $berarti)), 2),
            'nib_bertampalan' => implode(', ', array_map(fn ($r) => $r->nib, $berarti)),
        ];
    }
}

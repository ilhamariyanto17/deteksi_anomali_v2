<?php

namespace App\Services;

use App\Models\ShpFeature;
use App\Support\AnomaliSldBuilder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Menu "Perbandingan Data Sebelum Cleansing": mencocokkan bidang SEBELUM cleansing
 * (shp_features_pembanding, per token) dengan bidang SESUDAH cleansing
 * (shp_persil_cleansing, per dataset_id), lalu merekap 7 jenis anomali: diperbaiki,
 * masih anomali, dan anomali baru.
 *
 * Sisi "sebelum cleansing" berasal dari salah satu:
 *  - data SHP project (shp_features) yang DISALIN ke shp_features_pembanding (salinDariProject), atau
 *  - SHP yang diunggah sementara bila project belum punya data sebelum cleansing
 *    (ShpImportService::prosesPembanding).
 * Sisi "sesudah cleansing" = data hasil impor tujuan "Data Cleansing" (shp_persil_cleansing).
 *
 * Tidak mengubah apa pun di shp_features maupun shp_persil_cleansing — keduanya HANYA dibaca.
 *
 * Aturan pencocokan (satu-lawan-satu):
 *  1. NIB sama (NIB tidak kosong). Kalau satu NIB muncul lebih dari sekali di
 *     satu sisi, kemunculan ke-k dipasangkan dengan kemunculan ke-k di sisi lain
 *     (urut ID), supaya tidak terjadi pasangan berlipat.
 *  2. Sisa yang belum berpasangan dicocokkan lewat irisan geometri (IoU) >= ambang,
 *     dengan pasangan IoU tertinggi didahulukan. Ini menangkap bidang yang NIB-nya
 *     berubah/kosong tetapi bentuknya sama.
 *
 * Status bidang:
 *  - tetap   : berpasangan, IoU >= ambang_ubah (atau geometri tidak tersedia)
 *  - berubah : berpasangan, tetapi bentuknya bergeser (IoU < ambang_ubah)
 *  - hilang  : ada di data sebelum cleansing, tidak ada pasangannya di data cleansing
 *  - baru    : ada di data cleansing, tidak ada pasangannya di data sebelum cleansing
 *
 * Kategori per jenis anomali (rekonsiliasi pasti tutup):
 *   lama_total = diperbaiki + masih + hilang_anomali
 *   baru_total = masih + baru_muncul + baru_tanpa_pasangan
 */
class PerbandinganDataLamaService
{
    public const JENIS = [
        'overlap_gap', 'non_bidang', 'luar_adm', 'bidang_tdk_tepat',
        'luas_tdk_sesuai_su', 'bentuk_tdk_seragam', 'luas_tdk_wajar',
    ];

    public const WARNA = [
        'overlap_gap' => '#DC2626', 'non_bidang' => '#EA580C', 'luar_adm' => '#D97706',
        'bidang_tdk_tepat' => '#CA8A04', 'luas_tdk_sesuai_su' => '#65A30D',
        'bentuk_tdk_seragam' => '#0D9488', 'luas_tdk_wajar' => '#7C3AED',
    ];

    /** Kategori yang bisa difilter pada daftar/peta (nilai `kategori` di query). */
    public const KATEGORI = [
        // per jenis anomali (butuh parameter jenis)
        'diperbaiki', 'masih', 'baru_muncul', 'hilang_anomali', 'baru_tanpa_pasangan',
        // per status bidang
        'tetap', 'berubah', 'hilang', 'baru',
    ];

    /**
     * Jalankan pencocokan dan simpan hasilnya ke pembanding_hasil (menimpa hasil
     * sebelumnya untuk token yang sama).
     *
     * @return array{pasangan:int, via_nib:int, via_geometri:int}
     */
    public function bandingkan(string $token, ?int $datasetId, float $ambangIou = 0.5, float $ambangUbah = 0.95, ?string $tokenSesudah = null): array
    {
        $datasetId ??= 0; // SHP sesudah cleansing unggahan tidak punya project
        $ambangIou = max(0.05, min(1.0, $ambangIou));
        $ambangUbah = max(0.05, min(1.0, $ambangUbah));

        // Sisi "sesudah cleansing": data cleansing project (shp_persil_cleansing, per dataset_id) ATAU SHP sesudah cleansing
        // yang diunggah sementara (shp_features_pembanding, per token_sesudah). Nilai disisipkan langsung (sudah divalidasi:
        // dataset_id integer, token 40 karakter alfanumerik) supaya urutan binding query tidak berubah.
        if ($tokenSesudah !== null && preg_match('/^[A-Za-z0-9]{40}$/', $tokenSesudah) !== 1) {
            throw new \RuntimeException('Token data sesudah cleansing tidak valid.');
        }
        $tabelBaru = $tokenSesudah !== null ? 'shp_features_pembanding' : 'shp_persil_cleansing';
        $kondBaru = fn (string $a) => $tokenSesudah !== null
            ? "{$a}.token = '{$tokenSesudah}'"
            : "{$a}.dataset_id = ".(int) $datasetId;

        return DB::transaction(function () use ($token, $datasetId, $ambangIou, $ambangUbah, $tokenSesudah, $tabelBaru, $kondBaru) {
            $sesi = DB::table('shp_features_pembanding')
                ->where('token', $token)
                ->selectRaw('MIN(kantah_id) as kantah_id, MIN(kedaluwarsa_pada) as kedaluwarsa_pada, COUNT(*) as jumlah')
                ->first();

            if (! $sesi || (int) $sesi->jumlah === 0) {
                throw new \RuntimeException('Data pembanding tidak ditemukan atau sudah kedaluwarsa. Mulai ulang perbandingan (pakai data project atau unggah ulang SHP data sebelum cleansing).');
            }

            if ($tokenSesudah !== null) {
                if (DB::table('shp_features_pembanding')->where('token', $tokenSesudah)->doesntExist()) {
                    throw new \RuntimeException('Data sesudah cleansing (SHP unggahan) tidak ditemukan atau sudah kedaluwarsa. Mulai ulang perbandingan.');
                }
            } elseif ($this->jumlahCleansing($datasetId) === 0) {
                throw new \RuntimeException('Project ini belum punya data cleansing (atau sudah dihapus). Impor dulu lewat Impor Data dengan tujuan "Data Cleansing", atau unggah SHP data sesudah cleansing.');
            }

            DB::table('pembanding_hasil')->where('token', $token)->delete();

            DB::statement('DROP TABLE IF EXISTS tmp_pasangan');
            DB::statement('CREATE TEMP TABLE tmp_pasangan (lid BIGINT, bid VARCHAR(80), via VARCHAR(10), iou DOUBLE PRECISION) ON COMMIT DROP');

            // --- Tahap 1: NIB sama, kemunculan ke-k dengan kemunculan ke-k ---------------
            DB::statement(
                'INSERT INTO tmp_pasangan (lid, bid, via, iou)
                 WITH lama AS (
                     SELECT row_id AS lid, NULLIF(TRIM(nib), \'\') AS nib, geom,
                            ROW_NUMBER() OVER (PARTITION BY NULLIF(TRIM(nib), \'\') ORDER BY row_id) AS rn
                     FROM shp_features_pembanding WHERE token = ?
                 ),
                 baru AS (
                     SELECT id AS bid, NULLIF(TRIM(nib), \'\') AS nib, geom,
                            ROW_NUMBER() OVER (PARTITION BY NULLIF(TRIM(nib), \'\') ORDER BY id) AS rn
                     FROM '.$tabelBaru.' x WHERE '.$kondBaru('x').'
                 )
                 SELECT l.lid, b.bid, \'nib\', '.$this->sqlIou('l.geom', 'b.geom').'
                 FROM lama l
                 JOIN baru b ON b.nib = l.nib AND b.rn = l.rn
                 WHERE l.nib IS NOT NULL',
                [$token]
            );

            DB::statement('CREATE INDEX tmp_pasangan_lid ON tmp_pasangan (lid)');
            DB::statement('CREATE INDEX tmp_pasangan_bid ON tmp_pasangan (bid)');

            // --- Tahap 2: sisa yang belum berpasangan, lewat irisan geometri ---------------
            DB::statement(
                'INSERT INTO tmp_pasangan (lid, bid, via, iou)
                 SELECT DISTINCT ON (d.bid) d.lid, d.bid, \'geometri\', d.iou
                 FROM (
                     SELECT DISTINCT ON (c.lid) c.lid, c.bid, c.iou
                     FROM (
                         SELECT l.row_id AS lid, b.id AS bid, '.$this->sqlIou('l.geom', 'b.geom').' AS iou
                         FROM shp_features_pembanding l
                         JOIN '.$tabelBaru.' b
                           ON '.$kondBaru('b').' AND l.geom && b.geom AND ST_Intersects(l.geom, b.geom)
                         WHERE l.token = ?
                           AND l.geom IS NOT NULL
                           AND NOT EXISTS (SELECT 1 FROM tmp_pasangan p WHERE p.lid = l.row_id)
                           AND NOT EXISTS (SELECT 1 FROM tmp_pasangan p WHERE p.bid = b.id)
                     ) c
                     WHERE c.iou >= CAST(? AS double precision)
                     ORDER BY c.lid, c.iou DESC
                 ) d
                 ORDER BY d.bid, d.iou DESC',
                [$token, $ambangIou]
            );

            // --- Gabungkan: semua bidang lama + bidang project yang belum berpasangan ----
            $kolomL = [];
            $kolomB = [];
            $selL = [];
            $selB = [];
            $selBaruSaja = [];
            foreach (self::JENIS as $kode) {
                $kolomL[] = 'l_'.$kode;
                $kolomB[] = 'b_'.$kode;
                $selL[] = 'COALESCE(l.anomali_'.$kode.', false)';
                $selB[] = 'COALESCE(b.anomali_'.$kode.', false)';
                $selBaruSaja[] = 'false';
            }

            $kolomInsert = implode(', ', array_merge(
                ['token', 'kantah_id', 'dataset_id', 'kedaluwarsa_pada', 'lid', 'bid', 'via', 'iou', 'status',
                    'nib_lama', 'nib_baru', 'sa_lama', 'sa_baru'],
                $kolomL,
                $kolomB
            ));

            // Cabang 1: setiap bidang data sebelum cleansing (berpasangan atau tidak).
            DB::statement(
                "INSERT INTO pembanding_hasil ({$kolomInsert})
                 SELECT CAST(? AS varchar), CAST(? AS bigint), CAST(? AS bigint), CAST(? AS timestamp), l.row_id, b.id, p.via, p.iou,
                        CASE WHEN b.id IS NULL THEN 'hilang'
                             WHEN p.iou IS NOT NULL AND p.iou < CAST(? AS double precision) THEN 'berubah'
                             ELSE 'tetap' END,
                        l.nib, b.nib, l.status_anomali, b.status_anomali,
                        ".implode(', ', $selL).', '.implode(', ', $selB)."
                 FROM shp_features_pembanding l
                 LEFT JOIN tmp_pasangan p ON p.lid = l.row_id
                 LEFT JOIN {$tabelBaru} b ON b.id = p.bid AND ".$kondBaru('b')."
                 WHERE l.token = ?",
                [$token, $sesi->kantah_id, $datasetId, $sesi->kedaluwarsa_pada, $ambangUbah, $token]
            );

            // Cabang 2: bidang project yang tidak punya pasangan di data sebelum cleansing => "baru".
            DB::statement(
                "INSERT INTO pembanding_hasil ({$kolomInsert})
                 SELECT CAST(? AS varchar), CAST(? AS bigint), CAST(? AS bigint), CAST(? AS timestamp), NULL, b.id, NULL, NULL, 'baru',
                        NULL, b.nib, NULL, b.status_anomali,
                        ".implode(', ', $selBaruSaja).', '.implode(', ', $selB)."
                 FROM {$tabelBaru} b
                 WHERE ".$kondBaru('b')."
                   AND NOT EXISTS (SELECT 1 FROM tmp_pasangan p WHERE p.bid = b.id)",
                [$token, $sesi->kantah_id, $datasetId, $sesi->kedaluwarsa_pada]
            );

            $via = DB::table('tmp_pasangan')->selectRaw('via, COUNT(*) as n')->groupBy('via')->pluck('n', 'via');

            return [
                'pasangan' => (int) $via->sum(),
                'via_nib' => (int) ($via['nib'] ?? 0),
                'via_geometri' => (int) ($via['geometri'] ?? 0),
            ];
        });
    }


    /** Jumlah persil hasil cleansing (shp_persil_cleansing) milik satu project. */
    public function jumlahCleansing(int $datasetId): int
    {
        return (int) DB::table('shp_persil_cleansing')->where('dataset_id', $datasetId)->count();
    }

    /** Jumlah bidang data sebelum cleansing milik project (shp_features, hasil impor SHP standar). */
    public function jumlahSebelumCleansing(int $datasetId): int
    {
        return (int) DB::table('shp_features')->where('dataset_id', $datasetId)->count();
    }

    /**
     * Siapkan sisi "sebelum cleansing" dari data SHP project (shp_features) TANPA unggah:
     * bidang project disalin ke shp_features_pembanding berkode $token (sementara, ikut
     * TTL yang sama dengan unggahan). shp_features sendiri hanya dibaca.
     *
     * Kolom yang disalin = irisan kolom kedua tabel (kecuali kolom khusus pembanding),
     * jadi tetap aman bila skema shp_features bertambah kolom di kemudian hari.
     *
     * @return array{jumlah_fitur:int, jumlah_anomali:int}
     */
    public function salinDariProject(string $token, int $datasetId, ?int $kantahId, \DateTimeInterface $kedaluwarsaPada): array
    {
        $khusus = ['row_id', 'token', 'kantah_id', 'kedaluwarsa_pada'];
        $kolom = array_values(array_diff(
            array_intersect(Schema::getColumnListing('shp_features'), Schema::getColumnListing('shp_features_pembanding')),
            $khusus
        ));
        $daftar = implode(', ', array_map(fn (string $k) => '"'.str_replace('"', '""', $k).'"', $kolom));

        return DB::transaction(function () use ($token, $datasetId, $kantahId, $kedaluwarsaPada, $daftar) {
            DB::statement(
                "INSERT INTO shp_features_pembanding ({$daftar}, token, kantah_id, kedaluwarsa_pada)
                 SELECT {$daftar}, CAST(? AS varchar), CAST(? AS bigint), CAST(? AS timestamp)
                 FROM shp_features WHERE dataset_id = ?",
                [$token, $kantahId, $kedaluwarsaPada->format('Y-m-d H:i:s'), $datasetId]
            );

            $r = DB::table('shp_features_pembanding')->where('token', $token)
                ->selectRaw("COUNT(*) AS jumlah, COUNT(*) FILTER (WHERE status_anomali = 'anomali') AS anomali")
                ->first();

            return ['jumlah_fitur' => (int) $r->jumlah, 'jumlah_anomali' => (int) $r->anomali];
        });
    }

    /** Apakah token ini sudah pernah dibandingkan (ada baris hasilnya)? */
    public function sudahDibandingkan(string $token): bool
    {
        return DB::table('pembanding_hasil')->where('token', $token)->exists();
    }

    /**
     * Ringkasan: angka umum + rekap per 7 jenis anomali.
     *
     * @return array{umum:array, per_jenis:list<array>}
     */
    public function ringkasan(string $token): array
    {
        $agg = [
            'COUNT(*) FILTER (WHERE lid IS NOT NULL) AS total_lama',
            'COUNT(*) FILTER (WHERE bid IS NOT NULL) AS total_baru',
            "COUNT(*) FILTER (WHERE status = 'tetap') AS tetap",
            "COUNT(*) FILTER (WHERE status = 'berubah') AS berubah",
            "COUNT(*) FILTER (WHERE status = 'hilang') AS hilang",
            "COUNT(*) FILTER (WHERE status = 'baru') AS baru",
            "COUNT(*) FILTER (WHERE via = 'nib') AS via_nib",
            "COUNT(*) FILTER (WHERE via = 'geometri') AS via_geometri",
            "COUNT(*) FILTER (WHERE sa_lama = 'anomali') AS anomali_lama",
            "COUNT(*) FILTER (WHERE sa_baru = 'anomali') AS anomali_baru",
        ];

        foreach (self::JENIS as $k) {
            foreach (self::KATEGORI_JENIS_SQL as $nama => $kondisi) {
                $agg[] = 'COUNT(*) FILTER (WHERE '.str_replace('{j}', $k, $kondisi).") AS {$k}__{$nama}";
            }
        }

        $row = (array) DB::table('pembanding_hasil')->where('token', $token)->selectRaw(implode(', ', $agg))->first();

        $umum = [];
        foreach (['total_lama', 'total_baru', 'tetap', 'berubah', 'hilang', 'baru', 'via_nib', 'via_geometri', 'anomali_lama', 'anomali_baru'] as $k) {
            $umum[$k] = (int) ($row[$k] ?? 0);
        }

        $label = ShpFeature::LABEL_JENIS_ANOMALI;
        $perJenis = [];
        foreach (self::JENIS as $k) {
            $item = ['kode' => $k, 'label' => $label[$k] ?? $k, 'warna' => AnomaliSldBuilder::warnaJenis()[$k] ?? self::WARNA[$k] ?? '#64748B'];
            foreach (array_keys(self::KATEGORI_JENIS_SQL) as $nama) {
                $item[$nama] = (int) ($row["{$k}__{$nama}"] ?? 0);
            }
            $perJenis[] = $item;
        }

        return ['umum' => $umum, 'per_jenis' => $perJenis];
    }

    /**
     * Kondisi SQL tiap kategori per jenis ({j} diganti kode jenis). Dipakai bersama
     * oleh ringkasan() dan kondisiKategori() supaya angka di kartu = isi daftar.
     */
    private const KATEGORI_JENIS_SQL = [
        'lama_total' => 'lid IS NOT NULL AND l_{j}',
        'baru_total' => 'bid IS NOT NULL AND b_{j}',
        'diperbaiki' => 'lid IS NOT NULL AND bid IS NOT NULL AND l_{j} AND NOT b_{j}',
        'masih' => 'lid IS NOT NULL AND bid IS NOT NULL AND l_{j} AND b_{j}',
        'baru_muncul' => 'lid IS NOT NULL AND bid IS NOT NULL AND NOT l_{j} AND b_{j}',
        'hilang_anomali' => 'bid IS NULL AND l_{j}',
        'baru_tanpa_pasangan' => 'lid IS NULL AND b_{j}',
    ];

    /**
     * Query dasar pembanding_hasil terfilter jenis + kategori (+ cari NIB).
     * Dipakai daftar() dan idUntukPeta().
     */
    public function queryHasil(string $token, ?string $jenis, ?string $kategori, ?string $cari = null)
    {
        $q = DB::table('pembanding_hasil')->where('token', $token);

        if ($jenis !== null && $jenis !== '' && ! in_array($jenis, self::JENIS, true)) {
            throw new \InvalidArgumentException('Jenis anomali tidak dikenal.');
        }
        if ($kategori !== null && $kategori !== '' && ! in_array($kategori, self::KATEGORI, true)) {
            throw new \InvalidArgumentException('Kategori tidak dikenal.');
        }

        if ($kategori && isset(self::KATEGORI_JENIS_SQL[$kategori]) ) {
            if (! $jenis) {
                throw new \InvalidArgumentException('Kategori ini butuh parameter jenis anomali.');
            }
            $q->whereRaw(str_replace('{j}', $jenis, self::KATEGORI_JENIS_SQL[$kategori]));
        } elseif ($kategori) {
            $q->where('status', $kategori);
            if ($jenis) {
                // status bidang + jenis: tampilkan bidang yang beranomali jenis tsb di salah satu sisi
                $q->whereRaw("(l_{$jenis} OR b_{$jenis})");
            }
        } elseif ($jenis) {
            $q->whereRaw("(l_{$jenis} OR b_{$jenis})");
        }

        if ($cari !== null && trim($cari) !== '') {
            $like = '%'.str_replace(['%', '_'], ['\\%', '\\_'], trim($cari)).'%';
            $q->where(fn ($w) => $w->where('nib_lama', 'ilike', $like)->orWhere('nib_baru', 'ilike', $like));
        }

        return $q;
    }

    /**
     * ID bidang untuk memfilter peta: row_id data sebelum cleansing (lid) & id data project (bid),
     * dibatasi $batas supaya CQL_FILTER tidak membengkak.
     *
     * @return array{lid:list<int>, bid:list<string>, terpotong:bool}
     */
    public function idUntukPeta(string $token, ?string $jenis, ?string $kategori, int $batas = 3000): array
    {
        $rows = $this->queryHasil($token, $jenis, $kategori)
            ->select('lid', 'bid')
            ->limit($batas + 1)
            ->get();

        $terpotong = $rows->count() > $batas;
        $rows = $rows->take($batas);

        return [
            'lid' => $rows->pluck('lid')->filter()->map(fn ($v) => (int) $v)->values()->all(),
            'bid' => $rows->pluck('bid')->filter()->values()->all(),
            'terpotong' => $terpotong,
        ];
    }

    /** Hapus satu perbandingan (data sebelum cleansing + hasil + catatan riwayat) milik satu token. */
    public function hapus(string $token, ?string $tokenSesudah = null): int
    {
        return DB::transaction(function () use ($token, $tokenSesudah) {
            // Token sisi sesudah cleansing (SHP unggahan) ikut dihapus; bila tidak diberikan, dicari dari catatan sesi.
            $tokenSesudah ??= DB::table('pembanding_sesi')->where('token', $token)->value('token_sesudah');
            $semua = array_values(array_filter([$token, $tokenSesudah]));

            DB::table('pembanding_hasil')->where('token', $token)->delete();
            DB::table('pembanding_sesi')->where('token', $token)->delete();

            return DB::table('shp_features_pembanding')->whereIn('token', $semua)->delete();
        });
    }

    /** Jumlah bidang pada SHP sesudah cleansing yang diunggah sementara (per token_sesudah). */
    public function jumlahSesudahUnggahan(string $tokenSesudah): int
    {
        return (int) DB::table('shp_features_pembanding')->where('token', $tokenSesudah)->count();
    }

    /**
     * Hapus data pembanding yang sudah kedaluwarsa (120 menit setelah diunggah);
     * dipanggil command terjadwal tiap menit. $semua = true menghapus SEMUA data
     * pembanding, termasuk yang belum kedaluwarsa.
     *
     * @return array{hasil:int, bidang:int, sesi:int}
     */
    public function hapusKedaluwarsa(bool $semua = false): array
    {
        return DB::transaction(function () use ($semua) {
            $hasil = DB::table('pembanding_hasil');
            $lama = DB::table('shp_features_pembanding');
            if (! $semua) {
                $hasil->where('kedaluwarsa_pada', '<', now());
                $lama->where('kedaluwarsa_pada', '<', now());
            }
            $nHasil = $hasil->delete();
            $nLama = $lama->delete();

            // Catatan riwayat yang sudah kedaluwarsa atau datanya sudah tidak ada (atau semua, bila $semua).
            $sesi = DB::table('pembanding_sesi');
            if (! $semua) {
                $sesi->where(function ($w) {
                    $w->where('kedaluwarsa_pada', '<', now())
                        ->orWhereNotExists(fn ($q) => $q->selectRaw('1')->from('shp_features_pembanding as f')->whereColumn('f.token', 'pembanding_sesi.token'));
                });
            }

            return ['hasil' => $nHasil, 'bidang' => $nLama, 'sesi' => $sesi->delete()];
        });
    }

    /**
     * Ekspresi SQL IoU (irisan / gabungan) dua geometri. NULL kalau salah satu
     * geometri kosong; 0 kalau tidak beririsan. ST_MakeValid menjaga agar satu
     * geometri bermasalah tidak menggagalkan seluruh perbandingan.
     */
    private function sqlIou(string $a, string $b): string
    {
        return "(SELECT CASE
                    WHEN v.ga IS NULL OR v.gb IS NULL THEN NULL
                    WHEN NOT ST_Intersects(v.ga, v.gb) THEN 0
                    ELSE ST_Area(ST_Intersection(v.ga, v.gb))
                         / NULLIF(ST_Area(v.ga) + ST_Area(v.gb) - ST_Area(ST_Intersection(v.ga, v.gb)), 0)
                 END
                 FROM (SELECT ST_MakeValid({$a}) AS ga, ST_MakeValid({$b}) AS gb OFFSET 0) v)";
    }
}

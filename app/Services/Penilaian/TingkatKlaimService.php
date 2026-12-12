<?php

namespace App\Services\Penilaian;

use App\Support\Penilaian\Tingkat;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

/**
 * Menghitung USULAN tingkat keparahan untuk klaim (penugasan) sampel penilaian, dari data bidang di
 * `shp_features` + berkas ambang `config/ambang_tingkat.json` (aturan di App\Support\Penilaian\Tingkat).
 *
 * Metrik yang BELUM ada datanya di aplikasi ini tidak dikarang: Shift (pergeseran) dan lebar Gap tidak
 * tersimpan, sehingga hasilnya "Tidak terhitung". Overlap dihitung dari irisan geometri (PostGIS), sama
 * dengan panel bukti pada detail klaim. Hasil di-cache per (versi ambang, bidang, jenis) agar daftar antrian
 * tidak menghitung ulang irisan geometri pada tiap permintaan.
 *
 * Layanan ini hanya MEMBACA; tidak mengubah data bidang, geometri, maupun penilaian.
 */
class TingkatKlaimService
{
    private const TTL_DETIK = 86400;       // 24 jam; kunci cache sudah memuat versi ambang, jadi aman lama
    private const UKURAN_POTONGAN = 100;   // potongan kecil: irisan geometri PostGIS mahal, jatah waktu dicek tiap potongan
    private const JATAH_DETIK = 15.0;      // batas waktu hitung dingin per permintaan (di bawah timeout klien & PHP-FPM)

    /**
     * @param  iterable<object{feature_id:string,jenis:string}|array{feature_id:string,jenis:string}>  $baris
     * @return array<string,array<string,mixed>>  kunci "{feature_id}|{jenis}" => hasil Tingkat::hitung
     */
    public function untukBaris(iterable $baris): array
    {
        $perlu = [];
        foreach ($baris as $r) {
            $fid = (string) (is_array($r) ? $r['feature_id'] : $r->feature_id);
            $jenis = (string) (is_array($r) ? $r['jenis'] : $r->jenis);
            $perlu[self::kunci($fid, $jenis)] = [$fid, $jenis];
        }
        if ($perlu === []) {
            return [];
        }

        $hasil = [];
        $cacheKey = fn (string $k) => 'tingkat_klaim:'.Tingkat::versi().':'.md5($k);
        $tersimpan = $this->cacheBanyak(array_map($cacheKey, array_keys($perlu)));
        $belum = [];
        foreach ($perlu as $k => $pasangan) {
            $c = $tersimpan[$cacheKey($k)] ?? null;
            if (is_array($c)) {
                $hasil[$k] = $c;
            } else {
                $belum[$k] = $pasangan;
            }
        }

        // Jenis non-overlap murah (satu query atribut), jadi dikerjakan lebih dulu; overlap_gap (irisan geometri
        // PostGIS) terakhir. Hitung dingin dibatasi JATAH_DETIK per permintaan: sisanya sementara "tidak terhitung",
        // TIDAK di-cache, dan dilanjutkan oleh permintaan berikutnya (atau `php artisan penilaian:hangatkan-tingkat`).
        // Dengan begitu antrian tidak pernah menggantung walau cache kosong.
        uasort($belum, fn ($a, $b) => ($a[1] === 'overlap_gap') <=> ($b[1] === 'overlap_gap'));
        @set_time_limit(60);
        $mulai = microtime(true);
        $baru = [];
        $tertunda = 0;
        foreach (array_chunk($belum, self::UKURAN_POTONGAN, true) as $potongan) {
            if ((microtime(true) - $mulai) > self::JATAH_DETIK) {
                foreach ($potongan as $k => [$fid, $jenis]) {
                    $hasil[$k] = Tingkat::hitung($jenis, []) + ['tingkat_tertunda' => true];
                    $tertunda++;
                }
                continue;
            }
            foreach ($this->hitungPotongan($potongan) as $k => $h) {
                $hasil[$k] = $h;
                $baru[$cacheKey($k)] = $h;
            }
        }
        $this->cacheSimpan($baru);
        if ($tertunda > 0) {
            Log::info('Tingkat klaim: jatah waktu habis, sisa dilanjutkan di permintaan berikutnya', ['tertunda' => $tertunda]);
        }

        return $hasil;
    }

    public static function kunci(string $featureId, string $jenis): string
    {
        return $featureId.'|'.$jenis;
    }

    // -------------------------------------------------------------------- hitung

    /** @param array<string,array{0:string,1:string}> $potongan */
    private function hitungPotongan(array $potongan): array
    {
        $ids = array_values(array_unique(array_map(fn ($p) => $p[0], $potongan)));
        $fitur = DB::table('shp_features')->whereIn('id', $ids)
            ->get(['id', 'luas_peta', 'luas_tertulis', 'selisih_luas', 'selisih_persen', 'penggunaan', 'jumlah_vertex'])
            ->keyBy(fn ($f) => (string) $f->id);

        $idOverlap = [];
        foreach ($potongan as [$fid, $jenis]) {
            if ($jenis === 'overlap_gap') {
                $idOverlap[$fid] = true;
            }
        }
        $overlap = $idOverlap ? $this->overlap(array_keys($idOverlap)) : [];

        $hasil = [];
        foreach ($potongan as $k => [$fid, $jenis]) {
            $f = $fitur[$fid] ?? null;
            if (! $f) {
                $hasil[$k] = Tingkat::hitung($jenis, []);
                continue;
            }
            $hasil[$k] = Tingkat::hitung($jenis, $this->metrik($jenis, $f, $overlap[$fid] ?? []));
        }

        return $hasil;
    }

    /** Metrik mentah per jenis (kunci mengikuti Tingkat::hitung). */
    private function metrik(string $jenis, object $f, array $overlap): array
    {
        $luasPeta = $f->luas_peta === null || $f->luas_peta === '' ? null : (float) $f->luas_peta;

        return match ($jenis) {
            'overlap_gap' => $overlap,
            'luas_su' => ['luaspeta_m2' => $luasPeta, 'selisih_m2' => $f->selisih_luas],
            'luas_tidak_wajar' => ['luaspeta_m2' => $luasPeta],
            'non_bidang' => ['luas_geom_m2' => $luasPeta, 'penggunaan' => $f->penggunaan],
            'potong_tahu' => ['luas_geom_m2' => $luasPeta, 'penggunaan' => $f->penggunaan, 'jumlah_vertex' => $f->jumlah_vertex],
            default => [], // shift & luar_adm: tidak ada metrik yang tersimpan
        };
    }

    /**
     * Total luas irisan (> 0,01 m²) tiap bidang dengan bidang lain di dataset yang sama, dan persennya terhadap
     * luas peta. Aturan yang sama dengan DetailKlaimService::bukti_overlap. Non-PostGIS: kosong ("tidak terhitung").
     *
     * @param  string[]  $featureIds
     * @return array<string,array{luas_overlap_m2:float,persen_overlap:?float}>
     */
    private function overlap(array $featureIds): array
    {
        if (DB::getDriverName() !== 'pgsql' || $featureIds === []) {
            return [];
        }
        try {
            $ph = implode(',', array_fill(0, count($featureIds), '?'));
            $baris = DB::select(
                "SELECT s.fid, SUM(s.luas) AS luas_irisan, MAX(s.luas_peta) AS luas_peta
                   FROM (
                     SELECT a.id AS fid,
                            COALESCE(NULLIF(a.luas_peta::text, '')::float8, ST_Area(a.geom::geography)) AS luas_peta,
                            ST_Area(ST_Intersection(ST_MakeValid(a.geom), ST_MakeValid(n.geom))::geography) AS luas
                       FROM shp_features a
                       JOIN shp_features n ON n.dataset_id = a.dataset_id AND n.id <> a.id
                        AND n.geom && a.geom AND ST_Intersects(a.geom, n.geom)
                      WHERE a.id IN ($ph)
                   ) s
                  WHERE s.luas > 0.01
                  GROUP BY s.fid",
                $featureIds
            );
        } catch (\Throwable $e) {
            Log::warning('Gagal menghitung overlap untuk tingkat', ['error' => $e->getMessage()]);

            return [];
        }
        $hasil = [];
        foreach ($baris as $r) {
            $irisan = round((float) $r->luas_irisan, 2);
            $lp = (float) $r->luas_peta;
            $hasil[(string) $r->fid] = [
                'luas_overlap_m2' => $irisan,
                'persen_overlap' => $lp > 0 ? round($irisan / $lp * 100, 1) : null,
            ];
        }

        return $hasil;
    }

    // --------------------------------------------------------------------- cache

    private function cacheBanyak(array $kunci): array
    {
        try {
            return Cache::many($kunci);
        } catch (\Throwable) {
            return [];
        }
    }

    private function cacheSimpan(array $nilai): void
    {
        if ($nilai === []) {
            return;
        }
        try {
            Cache::putMany($nilai, self::TTL_DETIK);
        } catch (\Throwable) {
            // cache hanya optimasi
        }
    }
}

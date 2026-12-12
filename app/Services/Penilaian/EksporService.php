<?php

namespace App\Services\Penilaian;

use App\Models\SamplingBatch;
use App\Support\JenisPenilaian;
use App\Support\Penilaian\GeoPackage;
use App\Support\Penilaian\Statistik;
use App\Support\Penilaian\Tm3;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * Ekspor data penilaian (CSV dan GeoPackage) untuk validator/admin. Berisi penanda kontrol/ganda/sumber,
 * jadi TIDAK PERNAH boleh dibuka untuk penilai (dijaga middleware di routes/api.php).
 *
 * Satu baris = satu penugasan (Kantah) atau satu titik (Lapangan), termasuk yang belum dinilai
 * (kolom hasil kosong), supaya cakupan sampel terlihat. Geometri: titik pusat bidang (WGS84).
 *
 * Bentuk `paket`: ['kolom' => [nama => TEXT|INTEGER|REAL|BOOLEAN], 'baris' => [['lon','lat','atribut'=>[…]], …]].
 */
class EksporService
{
    public function batch(string $metode, ?string $batchId = null, ?\App\Models\User $u = null): ?SamplingBatch
    {
        $q = SamplingBatch::query()->where('metode', $metode);
        if ($batchId) {
            return $q->find($batchId);
        }

        return SamplingBatch::terpilihUntuk($metode, $u)
            ?? $q->orderByDesc('created_at')->orderByDesc('id')->first();
    }

    private function waktu($v): ?string
    {
        return $v === null || $v === '' ? null : Carbon::parse($v)->toIso8601String();
    }

    /** @return array{kolom:array<string,string>,baris:array<int,array<string,mixed>>} */
    public function kantah(SamplingBatch $b, ?int $kantahId = null): array
    {
        $kolom = [
            'batch_id' => 'TEXT', 'klaim_id' => 'TEXT', 'nib' => 'TEXT', 'jenis' => 'TEXT', 'jenis_label' => 'TEXT',
            'kantah' => 'TEXT', 'desa' => 'TEXT', 'penilai' => 'TEXT', 'status_antrian' => 'TEXT',
            'keputusan' => 'TEXT', 'penyebab' => 'TEXT', 'keyakinan' => 'INTEGER', 'komentar' => 'TEXT',
            'durasi_detik' => 'INTEGER', 'ditandai_cepat' => 'BOOLEAN', 'dimulai_pada' => 'TEXT', 'disimpan_pada' => 'TEXT',
            'is_kontrol' => 'BOOLEAN', 'is_ganda' => 'BOOLEAN', 'grup_klaim' => 'TEXT',
        ];
        $baris = [];
        $rows = DB::table('penugasan_penilaian as p')
            ->leftJoin('penilaian_kantah as n', 'n.penugasan_id', '=', 'p.id')
            ->leftJoin('kantah as k', 'k.id', '=', 'p.kantah_id')
            ->leftJoin('users as pn', 'pn.id', '=', 'p.penilai_id')
            ->leftJoin('shp_features as f', 'f.id', '=', 'p.feature_id')
            ->where('p.batch_id', $b->id)
            ->when($kantahId !== null, fn ($q) => $q->where('p.kantah_id', $kantahId))
            ->orderBy('p.id')
            ->get(['p.id', 'p.nib', 'p.jenis', 'p.desa', 'p.status_antrian', 'p.is_kontrol', 'p.is_ganda', 'p.grup_klaim',
                'p.feature_id', 'k.nama as kantah', 'pn.username as penilai', 'n.keputusan', 'n.penyebab', 'n.keyakinan', 'n.komentar',
                'n.durasi_detik', 'n.ditandai_cepat', 'n.dimulai_pada', 'n.disimpan_pada', 'f.center_lat as lat', 'f.center_lng as lon']);
        $this->lengkapiKoordinat($rows);
        foreach ($rows as $r) {
            $baris[] = ['lon' => $r->lon, 'lat' => $r->lat, 'atribut' => [
                'batch_id' => $b->id, 'klaim_id' => 'K-'.$r->id, 'nib' => $r->nib, 'jenis' => $r->jenis,
                'jenis_label' => JenisPenilaian::valid($r->jenis) ? JenisPenilaian::label($r->jenis) : $r->jenis,
                'kantah' => $r->kantah, 'desa' => $r->desa, 'penilai' => $r->penilai, 'status_antrian' => $r->status_antrian,
                'keputusan' => $r->keputusan, 'penyebab' => $r->penyebab, 'keyakinan' => $r->keyakinan, 'komentar' => $r->komentar,
                'durasi_detik' => $r->durasi_detik, 'ditandai_cepat' => $r->keputusan === null ? null : (bool) $r->ditandai_cepat,
                'dimulai_pada' => $this->waktu($r->dimulai_pada), 'disimpan_pada' => $this->waktu($r->disimpan_pada),
                'is_kontrol' => (bool) $r->is_kontrol, 'is_ganda' => (bool) $r->is_ganda, 'grup_klaim' => $r->grup_klaim,
            ]];
        }

        return ['kolom' => $kolom, 'baris' => $baris];
    }

    /** @return array{kolom:array<string,string>,baris:array<int,array<string,mixed>>} */
    public function lapangan(SamplingBatch $b, ?int $kantahId = null): array
    {
        $kolom = [
            'batch_id' => 'TEXT', 'titik_id' => 'TEXT', 'nib' => 'TEXT', 'jenis' => 'TEXT', 'jenis_label' => 'TEXT',
            'kantah' => 'TEXT', 'desa' => 'TEXT', 'kecamatan' => 'TEXT', 'surveyor' => 'TEXT', 'status_antrian' => 'TEXT',
            'sumber' => 'TEXT', 'status' => 'TEXT', 'akurasi' => 'TEXT', 'pdop' => 'REAL', 'jumlah_titik_batas' => 'INTEGER',
            'titik_batas' => 'TEXT', 'x_pusat_peta' => 'REAL', 'y_pusat_peta' => 'REAL', 'zona_tm3' => 'TEXT',
            'dx_m' => 'REAL', 'dy_m' => 'REAL', 'besar_m' => 'REAL', 'azimut_derajat' => 'REAL', 'batas_fisik' => 'TEXT',
            'letak_adm' => 'TEXT', 'desa_lapangan' => 'TEXT', 'dikonfirmasi_aparat' => 'BOOLEAN', 'catatan' => 'TEXT',
            'durasi_detik' => 'INTEGER', 'ditandai_cepat' => 'BOOLEAN', 'dimulai_pada' => 'TEXT', 'disimpan_pada' => 'TEXT',
        ];
        $baris = [];
        $rows = DB::table('titik_lapangan as t')
            ->leftJoin('penilaian_lapangan as pl', 'pl.titik_id', '=', 't.id')
            ->leftJoin('kantah as k', 'k.id', '=', 't.kantah_id')
            ->leftJoin('users as sv', 'sv.id', '=', 't.surveyor_id')
            ->where('t.batch_id', $b->id)
            ->when($kantahId !== null, fn ($q) => $q->where('t.kantah_id', $kantahId))
            ->orderBy('t.id')
            ->get(['t.id', 't.nib', 't.jenis_tampil', 't.desa', 't.kecamatan', 't.lat', 't.lon', 't.sumber', 't.status_antrian',
                'k.nama as kantah', 'sv.username as surveyor', 'pl.status', 'pl.akurasi', 'pl.pdop', 'pl.titik_batas', 'pl.batas_fisik',
                'pl.dx_m', 'pl.dy_m', 'pl.letak_adm', 'pl.desa_lapangan', 'pl.dikonfirmasi_aparat', 'pl.catatan',
                'pl.durasi_detik', 'pl.dimulai_pada', 'pl.disimpan_pada']);
        foreach ($rows as $r) {
            $selesai = $r->status !== null;
            $pusat = ($r->lat !== null && $r->lon !== null) ? Tm3::maju((float) $r->lon, (float) $r->lat) : null;
            $pts = $r->titik_batas ? (json_decode($r->titik_batas, true) ?: []) : [];
            $dx = $r->dx_m === null ? null : (float) $r->dx_m;
            $dy = $r->dy_m === null ? null : (float) $r->dy_m;
            $baris[] = ['lon' => $r->lon, 'lat' => $r->lat, 'atribut' => [
                'batch_id' => $b->id, 'titik_id' => $r->id, 'nib' => $r->nib, 'jenis' => $r->jenis_tampil,
                'jenis_label' => JenisPenilaian::label($r->jenis_tampil), 'kantah' => $r->kantah, 'desa' => $r->desa,
                'kecamatan' => $r->kecamatan, 'surveyor' => $r->surveyor, 'status_antrian' => $r->status_antrian,
                'sumber' => $r->sumber, 'status' => $r->status, 'akurasi' => $r->akurasi,
                'pdop' => $r->pdop === null ? null : (float) $r->pdop, 'jumlah_titik_batas' => $selesai ? count($pts) : null,
                'titik_batas' => $pts ? implode(';', array_map(fn ($p) => ($p['nama'] ?? '').':'.$p['x'].':'.$p['y'].':'.($p['solusi'] ?? ''), $pts)) : null,
                'x_pusat_peta' => $pusat ? round($pusat['x'], 2) : null, 'y_pusat_peta' => $pusat ? round($pusat['y'], 2) : null,
                'zona_tm3' => $pusat['zona'] ?? null,
                'dx_m' => $dx, 'dy_m' => $dy,
                'besar_m' => $dx === null ? null : round(hypot($dx, $dy), 2),
                'azimut_derajat' => ($dx === null || hypot($dx, $dy) == 0.0) ? null : round(Statistik::azimut($dx, $dy), 1),
                'batas_fisik' => $r->batas_fisik, 'letak_adm' => $r->letak_adm, 'desa_lapangan' => $r->desa_lapangan,
                'dikonfirmasi_aparat' => $r->dikonfirmasi_aparat === null ? null : (bool) $r->dikonfirmasi_aparat,
                'catatan' => $r->catatan, 'durasi_detik' => $r->durasi_detik,
                'ditandai_cepat' => $selesai ? JenisPenilaian::terlaluCepat((int) $r->durasi_detik) : null,
                'dimulai_pada' => $this->waktu($r->dimulai_pada), 'disimpan_pada' => $this->waktu($r->disimpan_pada),
            ]];
        }

        return ['kolom' => $kolom, 'baris' => $baris];
    }

    /**
     * Bidang tanpa center_lat/center_lng (populasi klaim Kantah tidak mewajibkannya) mendapat titik pusat dari
     * geometrinya di PostgreSQL/PostGIS (ST_PointOnSurface: selalu di dalam poligon). Bila bukan PostgreSQL atau
     * kueri gagal, koordinat dibiarkan kosong (geometri NULL di GeoPackage; kolom lon/lat kosong di CSV).
     *
     * @param  iterable<object>  $rows  objek baris dengan properti feature_id, lat, lon (diubah di tempat)
     */
    private function lengkapiKoordinat(iterable $rows): void
    {
        if (DB::getDriverName() !== 'pgsql') {
            return;
        }
        $kosong = [];
        foreach ($rows as $r) {
            if ($r->lat === null || $r->lon === null) {
                $kosong[$r->feature_id][] = $r;
            }
        }
        foreach (array_chunk(array_keys($kosong), 500) as $ids) {
            try {
                $res = DB::table('shp_features')->whereIn('id', $ids)->whereNotNull('geom')
                    ->selectRaw('id, ST_Y(ST_PointOnSurface(geom)) as lat, ST_X(ST_PointOnSurface(geom)) as lon')->get();
            } catch (\Throwable $e) {
                \Illuminate\Support\Facades\Log::warning('Ekspor: gagal menghitung titik pusat dari geometri', ['error' => $e->getMessage()]);

                continue;
            }
            foreach ($res as $g) {
                foreach ($kosong[$g->id] ?? [] as $r) {
                    $r->lat = $g->lat;
                    $r->lon = $g->lon;
                }
            }
        }
    }

    /**
     * Penangkal CSV/formula injection: sel TEKS yang diawali = + - @ tab atau CR diberi awalan apostrof,
     * sehingga Excel/LibreOffice tidak mengevaluasinya sebagai rumus (komentar penilai adalah teks bebas).
     * Angka dan boolean tidak diubah.
     */
    public static function amanSel(mixed $v): string|int|float
    {
        if ($v === null) {
            return '';
        }
        if (is_bool($v)) {
            return $v ? 1 : 0;
        }
        if (is_int($v) || is_float($v)) {
            return $v;
        }
        $s = (string) $v;

        return $s !== '' && in_array($s[0], ['=', '+', '-', '@', "\t", "\r"], true) ? "'".$s : $s;
    }

    /** CSV UTF-8 dengan BOM (agar Excel membaca huruf non-ASCII dengan benar); kolom geometri: lon, lat. */
    public function csv(array $paket): string
    {
        $h = fopen('php://temp', 'r+');
        fwrite($h, "\xEF\xBB\xBF");
        fputcsv($h, [...array_keys($paket['kolom']), 'lon', 'lat'], ',', '"', '');
        foreach ($paket['baris'] as $b) {
            $sel = [];
            foreach (array_keys($paket['kolom']) as $k) {
                $sel[] = self::amanSel($b['atribut'][$k] ?? null);
            }
            $sel[] = self::amanSel($b['lon'] === null ? null : (float) $b['lon']);
            $sel[] = self::amanSel($b['lat'] === null ? null : (float) $b['lat']);
            fputcsv($h, $sel, ',', '"', '');
        }
        rewind($h);
        $isi = stream_get_contents($h);
        fclose($h);

        return $isi;
    }

    /** Tulis GeoPackage ke berkas sementara dan kembalikan path-nya (pemanggil menghapusnya). */
    public function gpkg(array $paket, string $tabel, string $deskripsi): string
    {
        $path = tempnam(sys_get_temp_dir(), 'gpkg');
        GeoPackage::tulis($path, $tabel, $deskripsi, $paket['kolom'], $paket['baris']);

        return $path;
    }
}

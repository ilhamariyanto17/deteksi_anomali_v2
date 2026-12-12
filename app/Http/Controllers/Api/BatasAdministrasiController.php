<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Layer Batas Administrasi (spesifikasi v0.5, A.6) di peta Penilaian Kantah dan Survei Lapangan.
 *
 *  GET /api/batas-administrasi?desa=&bbox=minLon,minLat,maxLon,maxLat
 *
 * Respons GeoJSON FeatureCollection berisi, untuk tiap desa/kelurahan, satu fitur garis (batas poligon,
 * properties.tipe = "garis") dan satu fitur titik label (properties.tipe = "label"). `tersedia: false`
 * bila tabel/geometri belum diisi (sumber data belum ditentukan). Data publik wilayah: tidak ada informasi
 * penilaian, jadi terbuka bagi penilai, validator, dan admin.
 */
class BatasAdministrasiController extends Controller
{
    private const BATAS_DEFAULT = 150;

    private const BATAS_MAKS = 300;

    private const SPAN_MAKS = 2.0; // derajat; mencegah bbox sangat luas

    public function index(Request $request): JsonResponse
    {
        $data = $request->validate([
            'desa' => ['nullable', 'string', 'max:80'],
            'bbox' => ['nullable', 'string', 'max:120'],
            'limit' => ['nullable', 'integer', 'between:1,'.self::BATAS_MAKS],
        ]);
        $desa = trim((string) ($data['desa'] ?? ''));
        $bbox = $this->bbox($data['bbox'] ?? null);
        if ($desa === '' && $bbox === null) {
            return response()->json(['message' => 'Isi desa atau bbox (minLon,minLat,maxLon,maxLat).', 'errors' => ['bbox' => ['desa atau bbox wajib diisi.']]], 422);
        }

        $kosong = ['type' => 'FeatureCollection', 'tersedia' => false, 'features' => []];
        if (DB::getDriverName() !== 'pgsql' || ! Schema::hasTable('batas_administrasi')) {
            return response()->json($kosong);
        }

        $where = ['geom IS NOT NULL'];
        $ikat = [];
        if ($bbox !== null) {
            $where[] = 'geom && ST_MakeEnvelope(?, ?, ?, ?, 4326)';
            array_push($ikat, ...$bbox);
        }
        if ($desa !== '') {
            $where[] = '(lower(nama) = lower(?) OR kode = ?)';
            array_push($ikat, $desa, $desa);
        }
        $ikat[] = (int) ($data['limit'] ?? self::BATAS_DEFAULT);

        $baris = DB::select(
            'SELECT id, kode, nama, kecamatan, ST_AsGeoJSON(ST_Boundary(geom), 6) AS garis, ST_AsGeoJSON(ST_PointOnSurface(geom), 6) AS titik
             FROM batas_administrasi WHERE '.implode(' AND ', $where).' ORDER BY nama, id LIMIT ?',
            $ikat
        );

        $fitur = [];
        foreach ($baris as $r) {
            $sifat = ['kode' => $r->kode, 'nama' => $r->nama, 'kecamatan' => $r->kecamatan];
            $fitur[] = ['type' => 'Feature', 'geometry' => json_decode($r->garis, true), 'properties' => $sifat + ['tipe' => 'garis']];
            $fitur[] = ['type' => 'Feature', 'geometry' => json_decode($r->titik, true), 'properties' => $sifat + ['tipe' => 'label']];
        }

        return response()->json(['type' => 'FeatureCollection', 'tersedia' => true, 'features' => $fitur]);
    }

    /** @return array{0:float,1:float,2:float,3:float}|null */
    private function bbox(?string $mentah): ?array
    {
        if ($mentah === null || trim($mentah) === '') {
            return null;
        }
        $p = array_map('trim', explode(',', $mentah));
        if (count($p) !== 4 || count(array_filter($p, 'is_numeric')) !== 4) {
            abort(422, 'bbox harus berformat minLon,minLat,maxLon,maxLat.');
        }
        [$x1, $y1, $x2, $y2] = array_map('floatval', $p);
        if ($x1 >= $x2 || $y1 >= $y2 || $x1 < -180 || $x2 > 180 || $y1 < -90 || $y2 > 90) {
            abort(422, 'bbox tidak valid.');
        }
        if (($x2 - $x1) > self::SPAN_MAKS || ($y2 - $y1) > self::SPAN_MAKS) {
            abort(422, 'bbox terlalu luas; perbesar zoom peta.');
        }

        return [$x1, $y1, $x2, $y2];
    }
}

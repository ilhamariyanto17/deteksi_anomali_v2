<?php

namespace App\Support;

use PDO;
use RuntimeException;

/**
 * Pembaca ATRIBUT GeoPackage (.gpkg) untuk "Validasi dengan hasil ArcGIS": hanya kolom non-geometri
 * yang dikirim ke browser (perbandingan dikerjakan di browser), jadi tanpa parsing geometri dan CRS.
 *
 * Satu berkas boleh berisi beberapa layer fitur; `$layerPilih` memilih salah satu (default: layer pertama).
 */
final class GeoPackageAtribut
{
    /**
     * @return array{layers: array<int,array{nama:string,n:int}>, layer:string, crs:string, fields: array<int,string>, rows: array<int,array<int,mixed>>}
     */
    public static function baca(string $path, ?string $layerPilih = null): array
    {
        if (! GeoPackageReader::adalahGeoPackage($path)) {
            throw new RuntimeException('Berkas bukan GeoPackage yang valid.');
        }
        if (! extension_loaded('pdo_sqlite')) {
            throw new RuntimeException('Ekstensi PHP pdo_sqlite belum aktif di server — GeoPackage tidak dapat dibaca.');
        }

        $db = new PDO('sqlite:'.$path);
        $db->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
        $db->setAttribute(PDO::ATTR_DEFAULT_FETCH_MODE, PDO::FETCH_NUM);

        $layer = $db->query(
            "SELECT c.table_name, g.column_name, g.srs_id FROM gpkg_contents c "
            ."JOIN gpkg_geometry_columns g ON g.table_name = c.table_name WHERE c.data_type = 'features' ORDER BY c.table_name"
        )->fetchAll();
        if (! $layer) {
            throw new RuntimeException('GeoPackage tidak berisi layer fitur.');
        }

        $daftar = [];
        foreach ($layer as [$tabel]) {
            $daftar[] = ['nama' => $tabel, 'n' => (int) $db->query('SELECT COUNT(*) FROM '.self::q($tabel))->fetchColumn()];
        }
        $pilih = $layer[0];
        foreach ($layer as $l) {
            if ($layerPilih !== null && $l[0] === $layerPilih) {
                $pilih = $l;
            }
        }
        [$tabel, $kolomGeom, $srs] = $pilih;

        // Kolom geometri dikenali dari nama (tanpa peduli huruf besar/kecil: ArcGIS menulis "SHAPE", gpkg_geometry_columns
        // bisa saja "shape"), dari tipe deklarasinya (POLYGON, MULTIPOLYGON, GEOMETRY, ...), dan dari BLOB berawalan "GP".
        $kolom = [];
        foreach ($db->query('PRAGMA table_info('.self::q($tabel).')')->fetchAll() as $c) {
            if (strcasecmp((string) $c[1], (string) $kolomGeom) === 0 || self::tipeGeometri((string) $c[2])) {
                continue;
            }
            $kolom[] = $c[1];
        }
        if (! $kolom) {
            throw new RuntimeException('Layer tidak punya kolom atribut.');
        }

        $crs = (string) ($db->query('SELECT srs_name FROM gpkg_spatial_ref_sys WHERE srs_id = '.(int) $srs)->fetchColumn() ?: 'EPSG:'.$srs);
        $stmt = $db->query('SELECT '.implode(', ', array_map([self::class, 'q'], $kolom)).' FROM '.self::q($tabel));
        $baris = [];
        while (($r = $stmt->fetch()) !== false) {
            foreach ($r as $i => $v) {
                if ($v !== null && ! is_int($v)) {
                    $r[$i] = self::bersihkan($v);
                }
            }
            $baris[] = $r;
        }

        return ['layers' => $daftar, 'layer' => $tabel, 'crs' => $crs, 'fields' => $kolom, 'rows' => $baris];
    }

    private static function tipeGeometri(string $tipe): bool
    {
        return (bool) preg_match('/^(GEOMETRY|POINT|LINESTRING|POLYGON|MULTIPOINT|MULTILINESTRING|MULTIPOLYGON|GEOMETRYCOLLECTION|CURVE|SURFACE|CIRCULARSTRING|COMPOUNDCURVE|CURVEPOLYGON|MULTICURVE|MULTISURFACE)$/i', trim($tipe));
    }

    /**
     * Nilai atribut harus aman di-JSON-kan: teks non-UTF-8 (mis. Windows-1252 dari ArcGIS) dikonversi, BLOB biner
     * (geometri/GUID mentah) jadi null, dan NaN/INF jadi null — kalau tidak, respons gagal dengan "Malformed UTF-8".
     */
    private static function bersihkan(mixed $v): mixed
    {
        if (is_float($v)) {
            return is_finite($v) ? $v : null;
        }
        if (! is_string($v) || $v === '') {
            return $v;
        }
        if (mb_check_encoding($v, 'UTF-8')) {
            return $v;
        }
        if (str_starts_with($v, 'GP') || str_contains($v, "\0")) {
            return null;
        }

        return mb_convert_encoding($v, 'UTF-8', 'Windows-1252');
    }

    private static function q(string $nama): string
    {
        return '"'.str_replace('"', '""', $nama).'"';
    }
}
<?php

namespace App\Support\Penilaian;

use PDO;

/**
 * Penulis GeoPackage (OGC 12-128r18) minimal: SATU lapisan titik (WGS84, SRID 4326) dengan atribut.
 * Cukup untuk dibuka di QGIS/ArcGIS/GDAL; tanpa indeks R-tree dan tanpa ekstensi.
 *
 * Isi berkas SQLite: application_id 'GPKG', user_version 10300 (GeoPackage 1.3),
 * gpkg_spatial_ref_sys (4326, -1, 0), gpkg_contents, gpkg_geometry_columns, dan tabel fitur
 * (fid, geom, atribut…). Geometri = GeoPackageBinary: 'GP' + versi 0 + flags (little-endian, tanpa envelope)
 * + srs_id + WKB Point. Baris tanpa koordinat disimpan dengan geom NULL.
 */
final class GeoPackage
{
    public const TIPE = ['TEXT', 'INTEGER', 'REAL', 'BOOLEAN'];

    /**
     * @param  array<string,string>  $kolom  nama kolom => TEXT|INTEGER|REAL|BOOLEAN (urutan = urutan kolom)
     * @param  iterable<array{lon:?float,lat:?float,atribut:array<string,mixed>}>  $baris
     * @return int jumlah baris tertulis
     */
    public static function tulis(string $path, string $tabel, string $deskripsi, array $kolom, iterable $baris): int
    {
        if (! preg_match('/^[a-z][a-z0-9_]*$/', $tabel)) {
            throw new \InvalidArgumentException("Nama tabel tidak valid: {$tabel}");
        }
        foreach ($kolom as $nama => $tipe) {
            if (! preg_match('/^[a-z][a-z0-9_]*$/', $nama) || ! in_array($tipe, self::TIPE, true) || in_array($nama, ['fid', 'geom'], true)) {
                throw new \InvalidArgumentException("Kolom tidak valid: {$nama} {$tipe}");
            }
        }
        if (is_file($path)) {
            unlink($path);
        }

        $db = new PDO('sqlite:'.$path);
        $db->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
        $db->exec('PRAGMA application_id = 1196444487'); // 0x47504B47 = "GPKG"
        $db->exec('PRAGMA user_version = 10300');

        $db->exec('CREATE TABLE gpkg_spatial_ref_sys (srs_name TEXT NOT NULL, srs_id INTEGER PRIMARY KEY, organization TEXT NOT NULL, organization_coordsys_id INTEGER NOT NULL, definition TEXT NOT NULL, description TEXT)');
        $db->exec('CREATE TABLE gpkg_contents (table_name TEXT NOT NULL PRIMARY KEY, data_type TEXT NOT NULL, identifier TEXT UNIQUE, description TEXT DEFAULT \'\', last_change DATETIME NOT NULL DEFAULT (strftime(\'%Y-%m-%dT%H:%M:%fZ\',\'now\')), min_x DOUBLE, min_y DOUBLE, max_x DOUBLE, max_y DOUBLE, srs_id INTEGER, CONSTRAINT fk_gc_r_srs_id FOREIGN KEY (srs_id) REFERENCES gpkg_spatial_ref_sys(srs_id))');
        $db->exec('CREATE TABLE gpkg_geometry_columns (table_name TEXT NOT NULL, column_name TEXT NOT NULL, geometry_type_name TEXT NOT NULL, srs_id INTEGER NOT NULL, z TINYINT NOT NULL, m TINYINT NOT NULL, CONSTRAINT pk_geom_cols PRIMARY KEY (table_name, column_name), CONSTRAINT uk_gc_table_name UNIQUE (table_name), CONSTRAINT fk_gc_tn FOREIGN KEY (table_name) REFERENCES gpkg_contents(table_name), CONSTRAINT fk_gc_srs FOREIGN KEY (srs_id) REFERENCES gpkg_spatial_ref_sys(srs_id))');

        $srs = $db->prepare('INSERT INTO gpkg_spatial_ref_sys VALUES (?,?,?,?,?,?)');
        $wgs84 = 'GEOGCS["WGS 84",DATUM["WGS_1984",SPHEROID["WGS 84",6378137,298.257223563,AUTHORITY["EPSG","7030"]],AUTHORITY["EPSG","6326"]],PRIMEM["Greenwich",0,AUTHORITY["EPSG","8901"]],UNIT["degree",0.0174532925199433,AUTHORITY["EPSG","9122"]],AUTHORITY["EPSG","4326"]]';
        $srs->execute(['WGS 84 geodetic', 4326, 'EPSG', 4326, $wgs84, 'longitude/latitude coordinates in decimal degrees on the WGS 84 spheroid']);
        $srs->execute(['Undefined Cartesian SRS', -1, 'NONE', -1, 'undefined', 'undefined Cartesian coordinate reference system']);
        $srs->execute(['Undefined geographic SRS', 0, 'NONE', 0, 'undefined', 'undefined geographic coordinate reference system']);

        $def = ['fid INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL', 'geom POINT'];
        foreach ($kolom as $nama => $tipe) {
            $def[] = "{$nama} {$tipe}";
        }
        $db->exec("CREATE TABLE {$tabel} (".implode(', ', $def).')');

        $daftar = array_keys($kolom);
        $ins = $db->prepare("INSERT INTO {$tabel} (geom".($daftar ? ', '.implode(', ', $daftar) : '').') VALUES (?'.str_repeat(',?', count($daftar)).')');
        $n = 0;
        $minX = $minY = $maxX = $maxY = null;
        $db->beginTransaction();
        foreach ($baris as $b) {
            $lon = $b['lon'] ?? null;
            $lat = $b['lat'] ?? null;
            $ada = is_numeric($lon) && is_numeric($lat) && abs((float) $lon) <= 180 && abs((float) $lat) <= 90;
            $nilai = [$ada ? self::titik((float) $lon, (float) $lat) : null];
            foreach ($kolom as $nama => $tipe) {
                $v = $b['atribut'][$nama] ?? null;
                $nilai[] = $v === null ? null : match ($tipe) {
                    'INTEGER', 'BOOLEAN' => (int) $v,
                    'REAL' => (float) $v,
                    default => (string) $v,
                };
            }
            $ins->bindValue(1, $nilai[0], $nilai[0] === null ? PDO::PARAM_NULL : PDO::PARAM_LOB);
            foreach (array_slice($nilai, 1) as $i => $v) {
                $ins->bindValue($i + 2, $v, $v === null ? PDO::PARAM_NULL : (is_int($v) ? PDO::PARAM_INT : PDO::PARAM_STR));
            }
            $ins->execute();
            $n++;
            if ($ada) {
                $minX = $minX === null ? (float) $lon : min($minX, (float) $lon);
                $maxX = $maxX === null ? (float) $lon : max($maxX, (float) $lon);
                $minY = $minY === null ? (float) $lat : min($minY, (float) $lat);
                $maxY = $maxY === null ? (float) $lat : max($maxY, (float) $lat);
            }
        }
        $db->commit();

        $db->prepare('INSERT INTO gpkg_contents (table_name, data_type, identifier, description, min_x, min_y, max_x, max_y, srs_id) VALUES (?,?,?,?,?,?,?,?,?)')
            ->execute([$tabel, 'features', $tabel, $deskripsi, $minX, $minY, $maxX, $maxY, 4326]);
        $db->prepare('INSERT INTO gpkg_geometry_columns VALUES (?,?,?,?,?,?)')->execute([$tabel, 'geom', 'POINT', 4326, 0, 0]);
        $db = null;

        return $n;
    }

    /** GeoPackageBinary untuk satu titik: header 8 byte + WKB Point (little-endian). */
    public static function titik(float $lon, float $lat, int $srid = 4326): string
    {
        // 'GP', versi 0, flags 0x01 (little-endian, tanpa envelope, tidak kosong), srs_id int32 LE.
        return 'GP'.pack('CC', 0, 0x01).pack('V', $srid).pack('C', 1).pack('V', 1).pack('e', $lon).pack('e', $lat);
    }
}

<?php

namespace App\Support;

use PDO;
use RuntimeException;
use Shapefile\Shapefile;

/**
 * Pembaca GeoPackage (.gpkg, OGC 12-128r18) dengan antarmuka yang sama seperti
 * Shapefile\ShapefileReader yang dipakai ShpImportService:
 *
 *   getShapeType(FORMAT_INT|FORMAT_STR), getFields(), fetchRecord()
 *   record: isDeleted(), getDataArray(), getGeoJSON()
 *
 * Dengan begitu SELURUH alur impor yang sudah ada (validasi kolom wajib, deteksi
 * anomali, transformasi proyeksi TM-3, penyimpanan ke PostGIS) berlaku sama persis
 * untuk file .gpkg — tidak ada jalur impor kedua yang harus dirawat.
 *
 * Aturan yang sama dengan jalur Shapefile:
 *  - SATU berkas = SATU layer fitur (berkas dengan beberapa layer ditolak dengan
 *    pesan yang menyebutkan nama layernya).
 *  - Hanya geometri 2D. Varian Z dilaporkan sebagai tipe *Z agar ditolak oleh
 *    ShpImportService::tentukanJenisGeometri().
 *  - Ring polygon yang tidak persis tertutup ditutup otomatis (setara
 *    ACTION_FORCE pada ShapefileReader).
 *  - Nama kolom DBF maks. 10 karakter, sedangkan GeoPackage tidak dibatasi. Nama
 *    panjang (mis. LUASSERAGAM) juga dikenali lewat alias 10 karakter pertamanya
 *    (LUASSERAGA) agar cocok dengan nama kolom yang dicari importer.
 */
class GeoPackageReader
{
    private PDO $db;

    private string $tabel;

    private string $kolomGeom;

    /** @var array<string,int> nama kolom atribut => 1 (urutan sesuai tabel) */
    private array $kolomAtribut = [];

    /** @var array<string,string> alias 10 karakter (UPPER) => nama kolom asli */
    private array $alias = [];

    private int $tipeShape;

    private string $labelShape;

    private string $keluarga; // 'polygon' | 'point' | 'line'

    private ?\PDOStatement $stmt = null;

    /**
     * @param  string  $path  path berkas .gpkg
     * @param  array  $opsi  diabaikan (kompatibel dengan opsi ShapefileReader); 'layer' => nama layer opsional
     */
    public function __construct(string $path, array $opsi = [])
    {
        if (! self::adalahGeoPackage($path)) {
            throw new RuntimeException('Berkas bukan GeoPackage yang valid (bukan database SQLite).');
        }
        if (! extension_loaded('pdo_sqlite')) {
            throw new RuntimeException('Ekstensi PHP pdo_sqlite belum aktif di server — GeoPackage tidak dapat dibaca.');
        }

        try {
            $this->db = new PDO('sqlite:'.$path);
            $this->db->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
            $this->db->setAttribute(PDO::ATTR_DEFAULT_FETCH_MODE, PDO::FETCH_ASSOC);
            $layer = $this->pilihLayer($opsi['layer'] ?? null);
        } catch (\PDOException $e) {
            throw new RuntimeException('GeoPackage tidak dapat dibaca: '.$e->getMessage());
        }

        $this->tabel = $layer['table_name'];
        $this->kolomGeom = $layer['column_name'];
        $this->tentukanTipe($layer);
        $this->bacaKolom();
    }

    /** Berkas berawalan header SQLite ("SQLite format 3\0")? Dipakai juga untuk mengenali .gpkg tanpa ekstensi. */
    public static function adalahGeoPackage(string $path): bool
    {
        $h = @fopen($path, 'rb');
        if (! $h) {
            return false;
        }
        $kepala = fread($h, 16);
        fclose($h);

        return $kepala === "SQLite format 3\0";
    }

    /**
     * Teks WKT sistem koordinat layer (dari gpkg_spatial_ref_sys), untuk ditulis sebagai
     * berkas .prj pendamping agar PrjTransformer bisa membaca proyeksinya. Null bila
     * CRS tidak terdefinisi (srs_id <= 0 / "undefined") — diperlakukan sebagai lon/lat.
     * CRS proyeksi selain Transverse Mercator ditolak (lebih baik gagal jelas daripada
     * menyimpan koordinat meter sebagai derajat).
     */
    public static function wktCrs(string $path): ?string
    {
        $r = new self($path);
        $srsId = (int) ($r->db->query(
            'SELECT srs_id FROM gpkg_geometry_columns WHERE table_name = '.$r->db->quote($r->tabel)
        )->fetchColumn() ?: 0);
        if ($srsId <= 0) {
            return null;
        }
        $wkt = $r->db->query('SELECT definition FROM gpkg_spatial_ref_sys WHERE srs_id = '.$srsId)->fetchColumn();
        $wkt = is_string($wkt) ? trim($wkt) : '';
        if ($wkt === '' || strtolower($wkt) === 'undefined') {
            return null;
        }

        $proyeksi = str_contains($wkt, 'PROJCS') || str_contains($wkt, 'PROJCRS') || str_contains($wkt, 'PROJECTEDCRS');
        if ($proyeksi && ! preg_match('/Transverse[_ ]Mercator|UTM/i', $wkt)) {
            throw new RuntimeException(
                "Sistem koordinat GeoPackage (EPSG/SRS {$srsId}) adalah proyeksi yang belum didukung sistem. "
                .'Ekspor ulang ke WGS84 (EPSG:4326) atau ke proyeksi Transverse Mercator/UTM (mis. TM-3) lalu unggah kembali.'
            );
        }

        return $wkt;
    }

    // ------------------------------------------------------------------ antarmuka ShapefileReader

    /** @param int $format Shapefile::FORMAT_INT (default) atau Shapefile::FORMAT_STR */
    public function getShapeType($format = null)
    {
        return $format === Shapefile::FORMAT_STR ? $this->labelShape : $this->tipeShape;
    }

    /** @return array<string,string> nama kolom => tipe (tipe tidak dipakai importer, hanya kuncinya) */
    public function getFields(): array
    {
        $hasil = [];
        foreach (array_keys($this->kolomAtribut) as $nama) {
            $hasil[$nama] = 'C';
        }
        foreach (array_keys($this->alias) as $alias) {
            $hasil[$alias] = 'C';
        }

        return $hasil;
    }

    /** @return GeoPackageRecord|false false bila sudah habis, seperti ShapefileReader::fetchRecord(). */
    public function fetchRecord()
    {
        if ($this->stmt === null) {
            $this->stmt = $this->db->query('SELECT * FROM '.$this->q($this->tabel));
        }

        $baris = $this->stmt->fetch();
        if ($baris === false) {
            return false;
        }

        $atribut = [];
        foreach ($this->kolomAtribut as $nama => $_) {
            $nilai = $baris[$nama] ?? null;
            $atribut[$nama] = is_resource($nilai) ? null : $nilai;
        }
        foreach ($this->alias as $alias => $asli) {
            $atribut[$alias] = $atribut[$asli];
        }

        $geojson = null;
        $blob = $baris[$this->kolomGeom] ?? null;
        if (is_resource($blob)) {
            $blob = stream_get_contents($blob);
        }
        if (is_string($blob) && $blob !== '') {
            $geom = self::geometriDariBlob($blob);
            if ($geom !== null) {
                $this->pastikanKeluarga($geom['type'], $baris);
                $geojson = json_encode($geom);
            }
        }

        return new GeoPackageRecord($atribut, $geojson);
    }

    // ------------------------------------------------------------------ inisialisasi

    private function pilihLayer(?string $diminta): array
    {
        $ada = $this->db->query("SELECT name FROM sqlite_master WHERE type='table' AND name IN ('gpkg_contents','gpkg_geometry_columns')")
            ->fetchAll(PDO::FETCH_COLUMN);
        if (count($ada) < 2) {
            throw new RuntimeException('Berkas SQLite ini bukan GeoPackage (tabel gpkg_contents/gpkg_geometry_columns tidak ada).');
        }

        $layer = $this->db->query(
            "SELECT g.table_name, g.column_name, g.geometry_type_name, g.srs_id, g.z, g.m
               FROM gpkg_geometry_columns g
               JOIN gpkg_contents c ON c.table_name = g.table_name
              WHERE c.data_type = 'features'
              ORDER BY g.table_name"
        )->fetchAll();

        if ($diminta !== null) {
            $layer = array_values(array_filter($layer, fn ($l) => strcasecmp($l['table_name'], $diminta) === 0));
        }
        if (count($layer) === 0) {
            throw new RuntimeException('GeoPackage ini tidak berisi layer fitur (vektor).');
        }
        if (count($layer) > 1) {
            $nama = implode(', ', array_column($layer, 'table_name'));
            throw new RuntimeException(
                'GeoPackage ini berisi '.count($layer)." layer ({$nama}). Satu berkas hanya boleh berisi satu layer — "
                .'ekspor tiap layer ke GeoPackage terpisah lalu unggah satu per satu.'
            );
        }

        return $layer[0];
    }

    private function tentukanTipe(array $layer): void
    {
        $nama = strtoupper(trim((string) $layer['geometry_type_name']));
        $adaZ = ((int) $layer['z']) === 1 || (bool) preg_match('/Z$/', $nama);
        $dasar = preg_replace('/(ZM|Z|M)$/', '', $nama);

        // GEOMETRY (campuran/generik): tentukan dari fitur pertama yang berisi geometri.
        if ($dasar === 'GEOMETRY' || $dasar === '') {
            $sampel = $this->db->query(
                'SELECT '.$this->q($this->kolomGeom).' FROM '.$this->q($this->tabel)
                .' WHERE '.$this->q($this->kolomGeom).' IS NOT NULL LIMIT 1'
            )->fetchColumn();
            $geom = is_string($sampel) ? self::geometriDariBlob($sampel, true) : null;
            if ($geom === null) {
                throw new RuntimeException('GeoPackage ini tidak berisi geometri sama sekali.');
            }
            $dasar = strtoupper($geom['type']);
            $adaZ = $adaZ || ($geom['z'] ?? false);
        }

        $peta = [
            'POINT' => ['point', Shapefile::SHAPE_TYPE_POINT, Shapefile::SHAPE_TYPE_POINTZ, 'Point'],
            'LINESTRING' => ['line', Shapefile::SHAPE_TYPE_POLYLINE, Shapefile::SHAPE_TYPE_POLYLINEZ, 'PolyLine'],
            'MULTILINESTRING' => ['line', Shapefile::SHAPE_TYPE_POLYLINE, Shapefile::SHAPE_TYPE_POLYLINEZ, 'PolyLine'],
            'POLYGON' => ['polygon', Shapefile::SHAPE_TYPE_POLYGON, Shapefile::SHAPE_TYPE_POLYGONZ, 'Polygon'],
            'MULTIPOLYGON' => ['polygon', Shapefile::SHAPE_TYPE_POLYGON, Shapefile::SHAPE_TYPE_POLYGONZ, 'Polygon'],
            'MULTIPOINT' => ['multipoint', Shapefile::SHAPE_TYPE_MULTIPOINT, Shapefile::SHAPE_TYPE_MULTIPOINTZ, 'MultiPoint'],
        ];
        if (! isset($peta[$dasar])) {
            throw new RuntimeException(
                "Tipe geometri GeoPackage \"{$dasar}\" tidak didukung. Sistem hanya menerima "
                .'Polygon/MultiPolygon (bidang tanah), Point (titik pendukung) atau LineString (vektor garis).'
            );
        }

        [$this->keluarga, $int2d, $intZ, $label] = $peta[$dasar];
        $this->tipeShape = $adaZ ? $intZ : $int2d;
        $this->labelShape = $label.($adaZ ? 'Z' : '');
    }

    private function bacaKolom(): void
    {
        $semua = [];
        foreach ($this->db->query('PRAGMA table_info('.$this->q($this->tabel).')')->fetchAll() as $k) {
            if ($k['name'] === $this->kolomGeom) {
                continue;
            }
            // Kunci utama otomatis GeoPackage (fid) bukan atribut data — tidak ada padanannya di DBF.
            if ((int) $k['pk'] === 1 && in_array(strtolower($k['name']), ['fid', 'ogc_fid'], true)) {
                continue;
            }
            // Kolom BLOB non-geometri tidak bisa dipetakan ke atribut teks/angka.
            if (stripos((string) $k['type'], 'BLOB') !== false) {
                continue;
            }
            $this->kolomAtribut[$k['name']] = 1;
            $semua[] = $k['name'];
        }

        // Alias 10 karakter untuk nama kolom panjang — hanya bila tidak ambigu dan tidak bentrok.
        $hitungPrefiks = [];
        foreach ($semua as $nama) {
            if (strlen($nama) > 10) {
                $p = strtoupper(substr($nama, 0, 10));
                $hitungPrefiks[$p] = ($hitungPrefiks[$p] ?? 0) + 1;
            }
        }
        $namaUpper = array_map('strtoupper', $semua);
        foreach ($semua as $nama) {
            if (strlen($nama) <= 10) {
                continue;
            }
            $p = strtoupper(substr($nama, 0, 10));
            if (($hitungPrefiks[$p] ?? 0) === 1 && ! in_array($p, $namaUpper, true)) {
                $this->alias[$p] = $nama;
            }
        }
    }

    private function pastikanKeluarga(string $tipeGeoJson, array $baris): void
    {
        $keluarga = match ($tipeGeoJson) {
            'Polygon', 'MultiPolygon' => 'polygon',
            'Point' => 'point',
            'LineString', 'MultiLineString' => 'line',
            default => 'lain',
        };
        if ($keluarga !== $this->keluarga) {
            $id = $baris['fid'] ?? '?';
            throw new RuntimeException(
                "Layer GeoPackage berisi geometri campuran (fitur fid={$id} bertipe {$tipeGeoJson}, layer bertipe {$this->labelShape}). "
                .'Satu layer harus memuat satu jenis geometri saja.'
            );
        }
    }

    private function q(string $nama): string
    {
        return '"'.str_replace('"', '""', $nama).'"';
    }

    // ------------------------------------------------------------------ dekode geometri

    /**
     * GeoPackageBinary -> ['type' => ..., 'coordinates' => ...] (GeoJSON 2D), atau null untuk geometri kosong.
     * Dengan $infoZ = true, hasilnya memuat kunci 'z' (apakah WKB berdimensi Z) — dipakai deteksi tipe.
     */
    public static function geometriDariBlob(string $blob, bool $infoZ = false): ?array
    {
        if (strlen($blob) < 8 || $blob[0] !== 'G' || $blob[1] !== 'P') {
            throw new RuntimeException('Geometri GeoPackage rusak (header "GP" tidak ditemukan).');
        }
        $flags = ord($blob[3]);
        if (($flags >> 4) & 1) {
            return null; // bendera "empty geometry"
        }
        $ukuranEnvelope = [0, 32, 48, 48, 64][($flags >> 1) & 7] ?? null;
        if ($ukuranEnvelope === null) {
            throw new RuntimeException('Geometri GeoPackage rusak (indikator envelope tidak valid).');
        }

        $wkb = substr($blob, 8 + $ukuranEnvelope);
        $o = 0;
        $z = false;
        $geom = self::bacaWkb($wkb, $o, $z);
        if ($geom === null) {
            return null;
        }
        if ($infoZ) {
            $geom['z'] = $z;
        }

        return $geom;
    }

    private static function bacaWkb(string $b, int &$o, bool &$adaZ): ?array
    {
        if ($o + 5 > strlen($b)) {
            throw new RuntimeException('Geometri GeoPackage rusak (WKB terpotong).');
        }
        $le = ord($b[$o]) === 1;
        $o++;
        $tipe = unpack($le ? 'V' : 'N', substr($b, $o, 4))[1];
        $o += 4;

        $z = false;
        $m = false;
        if ($tipe & 0x80000000) { // EWKB
            $z = true;
        }
        if ($tipe & 0x40000000) {
            $m = true;
        }
        if ($tipe & 0x20000000) { // EWKB: ada SRID tertanam
            $o += 4;
        }
        $dasar = $tipe & 0x0FFFFFFF;
        if ($dasar >= 1000) { // ISO WKB: 1000 = Z, 2000 = M, 3000 = ZM
            $ribuan = intdiv($dasar, 1000);
            $z = $z || $ribuan === 1 || $ribuan === 3;
            $m = $m || $ribuan === 2 || $ribuan === 3;
            $dasar %= 1000;
        }
        $adaZ = $adaZ || $z;
        $dim = 2 + ($z ? 1 : 0) + ($m ? 1 : 0);

        $int = function () use ($b, &$o, $le) {
            $v = unpack($le ? 'V' : 'N', substr($b, $o, 4))[1];
            $o += 4;

            return $v;
        };
        $titik = function () use ($b, &$o, $le, $dim) {
            $d = unpack(($le ? 'e' : 'E').$dim, substr($b, $o, 8 * $dim));
            $o += 8 * $dim;

            return [$d[1], $d[2]]; // Z/M dibuang (data 2D)
        };
        $garis = function () use ($int, $titik) {
            $n = $int();
            $hasil = [];
            for ($i = 0; $i < $n; $i++) {
                $hasil[] = $titik();
            }

            return $hasil;
        };
        $cincin = function () use ($garis) {
            $r = $garis();
            // Tutup ring yang tidak persis tertutup (setara ACTION_FORCE ShapefileReader).
            if (count($r) > 0 && $r[0] !== $r[count($r) - 1]) {
                $r[] = $r[0];
            }

            return $r;
        };
        $poligon = function () use ($int, $cincin) {
            $n = $int();
            $hasil = [];
            for ($i = 0; $i < $n; $i++) {
                $hasil[] = $cincin();
            }

            return $hasil;
        };

        switch ($dasar) {
            case 1:
                $p = $titik();
                if (is_nan($p[0]) || is_nan($p[1])) {
                    return null; // POINT EMPTY
                }

                return ['type' => 'Point', 'coordinates' => $p];
            case 2:
                $g = $garis();

                return $g ? ['type' => 'LineString', 'coordinates' => $g] : null;
            case 3:
                $g = $poligon();

                return $g ? ['type' => 'Polygon', 'coordinates' => $g] : null;
            case 4:
            case 5:
            case 6:
                $n = $int();
                $bagian = [];
                for ($i = 0; $i < $n; $i++) {
                    $sub = self::bacaWkb($b, $o, $adaZ);
                    if ($sub !== null) {
                        $bagian[] = $sub['coordinates'];
                    }
                }
                if (! $bagian) {
                    return null;
                }
                $nama = [4 => 'MultiPoint', 5 => 'MultiLineString', 6 => 'MultiPolygon'][$dasar];

                return ['type' => $nama, 'coordinates' => $bagian];
            default:
                throw new RuntimeException("Tipe geometri WKB {$dasar} tidak didukung (hanya Point, LineString, Polygon dan versi Multi-nya).");
        }
    }
}

/** Satu baris layer GeoPackage; meniru Shapefile\Geometry\* + record yang dipakai ShpImportService. */
class GeoPackageRecord
{
    public function __construct(private array $atribut, private ?string $geojson)
    {
    }

    public function isDeleted(): bool
    {
        return false;
    }

    public function getDataArray(): array
    {
        return $this->atribut;
    }

    /** String GeoJSON, atau null untuk geometri kosong (sama seperti ShapefileReader untuk "null shape"). */
    public function getGeoJSON(): ?string
    {
        return $this->geojson;
    }
}

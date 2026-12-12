<?php

namespace App\Console\Commands;

use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;

/**
 * Mengisi tabel batas_administrasi dari berkas GeoJSON poligon desa/kelurahan (WGS84 / EPSG:4326).
 *   php artisan batas-administrasi:impor batas_desa.geojson --nama=NAMOBJ --kode=KDEPUM --kecamatan=WADMKC --sumber="BIG 2024" --ganti
 * Berkas dalam meter (mis. TM-3): tambahkan --srid=23835; koordinat diubah ke WGS84 (4326) di database.
 * Berkas shapefile dikonversi dulu, mis.: ogr2ogr -f GeoJSON -t_srs EPSG:4326 batas_desa.geojson batas_desa.shp
 */
class ImporBatasAdministrasi extends Command
{
    protected $signature = 'batas-administrasi:impor {berkas : Jalur berkas GeoJSON}
        {--nama=nama : Properti nama desa/kelurahan}
        {--kode= : Properti kode wilayah (opsional)}
        {--kecamatan= : Properti nama kecamatan (opsional)}
        {--sumber= : Keterangan sumber data}
        {--srid=4326 : EPSG koordinat berkas (mis. 23835 = DGN95 TM-3 zona 49.1); diubah ke 4326 saat impor}
        {--ganti : Kosongkan tabel sebelum impor}';

    protected $description = 'Impor batas desa/kelurahan (GeoJSON) untuk layer Batas Administrasi';

    public function handle(): int
    {
        if (DB::getDriverName() !== 'pgsql') {
            $this->error('Impor batas administrasi membutuhkan PostgreSQL/PostGIS.');

            return self::FAILURE;
        }
        $srid = (int) $this->option('srid');
        if ($srid <= 0 || ($srid !== 4326 && ! DB::selectOne('SELECT 1 AS ada FROM spatial_ref_sys WHERE srid = ?', [$srid]))) {
            $this->error("SRID {$srid} tidak dikenal oleh PostGIS (tabel spatial_ref_sys).");

            return self::FAILURE;
        }
        $berkas = (string) $this->argument('berkas');
        if (! is_file($berkas)) {
            $this->error("Berkas tidak ditemukan: {$berkas}");

            return self::FAILURE;
        }
        $gj = json_decode((string) file_get_contents($berkas), true);
        $fitur = ($gj['type'] ?? null) === 'FeatureCollection' ? ($gj['features'] ?? []) : [];
        if ($fitur === []) {
            $this->error('GeoJSON harus berupa FeatureCollection yang berisi fitur.');

            return self::FAILURE;
        }

        $kNama = (string) $this->option('nama');
        $kKode = $this->option('kode') ?: null;
        $kKec = $this->option('kecamatan') ?: null;
        $sumber = $this->option('sumber') ?: null;

        $masuk = 0;
        $lewat = 0;
        DB::transaction(function () use ($fitur, $kNama, $kKode, $kKec, $sumber, $srid, &$masuk, &$lewat) {
            if ($this->option('ganti')) {
                DB::table('batas_administrasi')->delete();
            }
            foreach ($fitur as $f) {
                $tipe = $f['geometry']['type'] ?? null;
                $nama = trim((string) ($f['properties'][$kNama] ?? ''));
                if (! in_array($tipe, ['Polygon', 'MultiPolygon'], true) || $nama === '') {
                    $lewat++;

                    continue;
                }
                DB::insert(
                    'INSERT INTO batas_administrasi (kode, nama, kecamatan, sumber, geom, created_at, updated_at)
                     VALUES (?, ?, ?, ?, ST_Multi(ST_Force2D(ST_Transform(ST_MakeValid(ST_SetSRID(ST_GeomFromGeoJSON(?), ?)), 4326))), now(), now())',
                    [
                        $kKode ? (string) ($f['properties'][$kKode] ?? '') ?: null : null,
                        mb_substr($nama, 0, 80),
                        $kKec ? mb_substr((string) ($f['properties'][$kKec] ?? ''), 0, 80) ?: null : null,
                        $sumber,
                        json_encode($f['geometry']),
                        $srid,
                    ]
                );
                $masuk++;
            }
        });

        $this->info("Selesai: {$masuk} desa/kelurahan diimpor, {$lewat} fitur dilewati (bukan poligon atau tanpa nama).");

        return self::SUCCESS;
    }
}
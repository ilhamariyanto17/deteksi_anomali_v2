<?php

namespace Database\Seeders;

use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;

/**
 * Mengisi referensi wilayah administratif nasional dari nol:
 * Provinsi -> Kabupaten/Kota -> Kecamatan -> Desa/Kelurahan, lengkap kode
 * resmi & koordinat masing-masing.
 *
 * Tabel "wilayah_provinsis" di sini TERPISAH dari tabel "provinsis" yang
 * sudah ada (dipakai KantorBpn/PublikController) — sengaja dibuat minimal,
 * tanpa kolom metrik (jumlah_kantor/total_bidang/total_anomali).
 *
 * Sumber data: kode & nama wilayah + koordinat titik pusat Provinsi,
 * Kabupaten/Kota, dan Kecamatan berasal dari data terbuka (kompilasi kode
 * Kemendagri Permendagri No. 72/2019 + geocoding titik pusat wilayah).
 * TIDAK ada sumber terbuka yang punya koordinat resmi/hasil survei sampai
 * level Desa/Kelurahan (±82.000 desa se-Indonesia) — jadi titik Desa
 * digenerate deterministik di sekitar titik pusat kecamatan induknya
 * (kolom koordinat_estimasi = true menandainya). Kalau nanti tersedia data
 * survei/BIG resmi per desa, tinggal timpa baris yang koordinat_estimasi-nya
 * true.
 *
 * File CSV sumber ada di database/seeders/data/wilayah/. Import lewat
 * DB::table()->insert() per-chunk (bukan Eloquent) supaya ±89.500 baris
 * totalnya tetap cepat & hemat memori.
 */
class WilayahAdministratifSeeder extends Seeder
{
    private const UKURAN_CHUNK = 2000;

    public function run(): void
    {
        $dir = database_path('seeders/data/wilayah');

        $provinsiIdByKode = $this->importProvinsi("{$dir}/provinsi.csv");
        $kabupatenKotaIdByKode = $this->importKabupatenKota("{$dir}/kabupaten_kota.csv", $provinsiIdByKode);
        $kecamatanIdByKode = $this->importKecamatan("{$dir}/kecamatan.csv", $kabupatenKotaIdByKode);
        $this->importDesa("{$dir}/desa.csv", $kecamatanIdByKode);
    }

    /** @return array<string,int> kode provinsi (2 digit) => id baris wilayah_provinsis */
    private function importProvinsi(string $path): array
    {
        $now = now();
        $chunk = [];

        foreach ($this->bacaCsv($path) as [$kode, $nama, $lat, $lng]) {
            $chunk[] = [
                'kode' => $kode,
                'nama' => $nama,
                'lat' => $lat,
                'lng' => $lng,
                'created_at' => $now,
                'updated_at' => $now,
            ];
        }
        DB::table('wilayah_provinsis')->insert($chunk); // cuma 34 baris, tidak perlu di-chunk

        return DB::table('wilayah_provinsis')->pluck('id', 'kode')->all();
    }

    /** @return array<string,int> kode kabupaten/kota (4 digit) => id baris kabupaten_kotas */
    private function importKabupatenKota(string $path, array $provinsiIdByKode): array
    {
        $now = now();
        $chunk = [];
        $flush = function () use (&$chunk) {
            if ($chunk) {
                DB::table('kabupaten_kotas')->insert($chunk);
                $chunk = [];
            }
        };

        foreach ($this->bacaCsv($path) as [$kode, $provKode, $nama, $tipe, $lat, $lng]) {
            $provinsiId = $provinsiIdByKode[$provKode] ?? null;
            if (! $provinsiId) {
                continue;
            }

            $chunk[] = [
                'kode' => $kode,
                'provinsi_id' => $provinsiId,
                'nama' => $nama,
                'tipe' => $tipe,
                'lat' => $lat,
                'lng' => $lng,
                'created_at' => $now,
                'updated_at' => $now,
            ];

            if (count($chunk) >= self::UKURAN_CHUNK) {
                $flush();
            }
        }
        $flush();

        return DB::table('kabupaten_kotas')->pluck('id', 'kode')->all();
    }

    /** @return array<string,int> kode kecamatan (7 digit) => id baris wilayah_kecamatans */
    private function importKecamatan(string $path, array $kabupatenKotaIdByKode): array
    {
        $now = now();
        $chunk = [];
        $flush = function () use (&$chunk) {
            if ($chunk) {
                DB::table('wilayah_kecamatans')->insert($chunk);
                $chunk = [];
            }
        };

        foreach ($this->bacaCsv($path) as [$kode, $kabKode, $nama, $lat, $lng]) {
            $kabupatenKotaId = $kabupatenKotaIdByKode[$kabKode] ?? null;
            if (! $kabupatenKotaId) {
                continue;
            }

            $chunk[] = [
                'kode' => $kode,
                'kabupaten_kota_id' => $kabupatenKotaId,
                'nama' => $nama,
                'lat' => $lat,
                'lng' => $lng,
                'created_at' => $now,
                'updated_at' => $now,
            ];

            if (count($chunk) >= self::UKURAN_CHUNK) {
                $flush();
            }
        }
        $flush();

        return DB::table('wilayah_kecamatans')->pluck('id', 'kode')->all();
    }

    private function importDesa(string $path, array $kecamatanIdByKode): void
    {
        $now = now();
        $chunk = [];
        $flush = function () use (&$chunk) {
            if ($chunk) {
                DB::table('wilayah_desas')->insert($chunk);
                $chunk = [];
            }
        };

        foreach ($this->bacaCsv($path) as [$kode, $kecKode, $nama, $lat, $lng]) {
            $kecamatanId = $kecamatanIdByKode[$kecKode] ?? null;
            if (! $kecamatanId) {
                continue;
            }

            $chunk[] = [
                'kode' => $kode,
                'kecamatan_id' => $kecamatanId,
                'nama' => $nama,
                'lat' => $lat,
                'lng' => $lng,
                'koordinat_estimasi' => true,
                'created_at' => $now,
                'updated_at' => $now,
            ];

            if (count($chunk) >= self::UKURAN_CHUNK) {
                $flush();
            }
        }
        $flush();
    }

    /** Membaca CSV baris per baris (streaming, bukan file_get_contents) sambil melewati header. */
    private function bacaCsv(string $path): \Generator
    {
        if (! is_file($path)) {
            throw new \RuntimeException("File data wilayah tidak ditemukan: {$path}. Pastikan folder database/seeders/data/wilayah sudah diekstrak.");
        }

        $handle = fopen($path, 'r');
        fgetcsv($handle); // buang header
        while (($row = fgetcsv($handle)) !== false) {
            yield $row;
        }
        fclose($handle);
    }
}

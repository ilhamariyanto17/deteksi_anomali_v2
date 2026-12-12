<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * Koreksi koordinat titik pusat wilayah referensi yang salah (dipakai peta
 * Beranda publik: titik per Provinsi & Kab/Kota). Seeder hanya jalan sekali,
 * jadi database yang SUDAH terisi perlu dikoreksi lewat migrasi ini.
 * CSV sumber (database/seeders/data/wilayah) sudah dikoreksi juga.
 *
 *  - DKI Jakarta & DI Yogyakarta : lintang bertanda positif (utara), seharusnya negatif (selatan).
 *  - Kab. Kepulauan Mentawai     : lintang bertanda positif, seharusnya negatif.
 *  - Kota Binjai                 : titik jatuh di Laut Natuna (3.8, 108.2); seharusnya Sumut (3.6, 98.49).
 *  - Kab. Empat Lawang           : titik jatuh di Sumut (3.2, 99.1); seharusnya Sumsel (-3.73, 102.93).
 */
return new class extends Migration
{
    public function up(): void
    {
        $prov = [
            '31' => [-6.1745, 106.8227],
            '34' => [-7.7956, 110.3695],
        ];
        foreach ($prov as $kode => [$lat, $lng]) {
            DB::table('wilayah_provinsis')->where('kode', $kode)->update(['lat' => $lat, 'lng' => $lng]);
        }

        $kab = [
            '1276' => [3.6001, 98.4854],
            '1301' => [-1.98917, 99.51889],
            '1611' => [-3.73, 102.93],
        ];
        foreach ($kab as $kode => [$lat, $lng]) {
            DB::table('kabupaten_kotas')->where('kode', $kode)->update(['lat' => $lat, 'lng' => $lng]);
        }
    }

    public function down(): void
    {
        // Koreksi data; tidak dikembalikan ke nilai yang salah.
    }
};

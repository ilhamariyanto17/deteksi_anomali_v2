<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Menambahkan 7 kolom boolean (satu per jenis anomali) pada shp_features,
 * mendampingi kolom `jenis_anomali` (JSON array) yang sudah ada.
 *
 * KENAPA: peta (WMS GeoServer) memfilter jenis anomali lewat CQL_FILTER, dan
 * CQL_FILTER TIDAK bisa membaca langsung kolom bertipe JSON (`jenis_anomali`)
 * — GeoServer tidak mengekspos kolom JSON sebagai atribut yang bisa
 * dibandingkan lewat CQL. Sebagai solusi sebelumnya, frontend merakit
 * CQL_FILTER "id IN (...)" dari daftar ID hasil query Laravel — tapi
 * pendekatan itu gagal begitu jumlah ID banyak & tidak berurutan (URL request
 * ke WMS jadi kepanjangan), sehingga filter jenis anomali dilewati sama
 * sekali di peta (kategori "Overlap-gap" — biasanya kategori terbesar — jadi
 * yang paling sering kena).
 *
 * Kolom boolean di sini murni scalar (bukan JSON), jadi BISA langsung
 * dipakai CQL_FILTER (mis. "anomali_overlap_gap = true") — pendekatan ini
 * tidak lagi bergantung pada jumlah baris yang cocok sama sekali.
 */
return new class extends Migration
{
    /** kode jenis anomali (ShpFeature::LABEL_JENIS_ANOMALI) -> nama kolom boolean baru. */
    public const KOLOM_PER_KODE = [
        'overlap_gap' => 'anomali_overlap_gap',
        'non_bidang' => 'anomali_non_bidang',
        'luar_adm' => 'anomali_luar_adm',
        'bidang_tdk_tepat' => 'anomali_bidang_tdk_tepat',
        'luas_tdk_sesuai_su' => 'anomali_luas_tdk_sesuai_su',
        'bentuk_tdk_seragam' => 'anomali_bentuk_tdk_seragam',
        'luas_tdk_wajar' => 'anomali_luas_tdk_wajar',
    ];

    public function up(): void
    {
        Schema::table('shp_features', function (Blueprint $table) {
            foreach (self::KOLOM_PER_KODE as $kolom) {
                $table->boolean($kolom)->default(false)->index();
            }
        });

        // Backfill baris yang sudah ada dari kolom `jenis_anomali` (JSON) yang
        // sudah tersimpan sebelumnya, supaya data lama ikut bisa difilter
        // lewat kolom boolean baru tanpa perlu impor ulang SHP-nya.
        foreach (self::KOLOM_PER_KODE as $kode => $kolom) {
            DB::table('shp_features')
                ->whereNotNull('jenis_anomali')
                ->whereRaw("jenis_anomali::jsonb @> ?", [json_encode([$kode])])
                ->update([$kolom => true]);
        }
    }

    public function down(): void
    {
        Schema::table('shp_features', function (Blueprint $table) {
            $table->dropColumn(array_values(self::KOLOM_PER_KODE));
        });
    }
};

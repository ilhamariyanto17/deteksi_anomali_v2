<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Menambahkan kolom `kelurahan` pada shp_datasets — mendampingi `wilayah`
 * yang sudah ada (dipakai untuk menyimpan nama KECAMATAN, lihat komentar di
 * ShpDataset::segarkanRingkasan()).
 *
 * KENAPA: sebelum ini, `wilayah` diisi manual lewat form upload — tapi
 * frontend TIDAK PERNAH mengirim field itu (lihat resources/js/pages/admin/
 * ImporData.jsx, apiUploadShp cuma kirim `file` & `kategori`), jadi kolomnya
 * selalu kosong walau data KECAMATAN/KELURAHAN sebenarnya SUDAH ada di setiap
 * baris shp_features/shp_features_validasi (dibaca langsung dari atribut SHP
 * saat impor, lihat ShpImportService::bacaDanSimpan()).
 *
 * Baik `wilayah` (kecamatan) maupun `kelurahan` di sini sekarang dihitung
 * OTOMATIS dari data fitur yang benar-benar tersimpan tiap kali ada upload
 * baru (lihat ShpDataset::segarkanRingkasan()), bukan lagi input manual yang
 * mati.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('shp_datasets', function (Blueprint $table) {
            $table->string('kelurahan')->nullable()->after('wilayah');
        });
    }

    public function down(): void
    {
        Schema::table('shp_datasets', function (Blueprint $table) {
            $table->dropColumn('kelurahan');
        });
    }
};

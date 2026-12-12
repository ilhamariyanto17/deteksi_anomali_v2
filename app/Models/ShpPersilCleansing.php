<?php

namespace App\Models;

/**
 * Persil hasil impor dengan tujuan "Data Cleansing" (tabel shp_persil_cleansing,
 * lihat migrasi create_shp_persil_cleansing_table).
 *
 * Skema kolomnya SAMA PERSIS dengan ShpFeature (disalin lewat CREATE TABLE ...
 * LIKE), jadi cukup meng-extend ShpFeature apa adanya — constants anomali,
 * $fillable, $casts, accessor geometry, scope, dan relasi dataset()/upload()
 * ikut terwarisi tanpa duplikasi kode. Satu-satunya perbedaan: nama tabel.
 * Isolasi data standar vs cleansing terjadi karena ShpImportService meng-insert
 * ke Model class yang berbeda (lihat MODEL_PER_TIPE_DATA).
 */
class ShpPersilCleansing extends ShpFeature
{
    protected $table = 'shp_persil_cleansing';
}

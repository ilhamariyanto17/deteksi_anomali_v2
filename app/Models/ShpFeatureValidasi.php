<?php

namespace App\Models;

/**
 * Baris bidang tanah hasil impor oleh user ber-type "validator" — skema
 * kolomnya SAMA PERSIS dengan ShpFeature (lihat migrasi
 * create_shp_features_validasi_table), makanya cukup meng-extend ShpFeature
 * apa adanya (constants LABEL_JENIS_ANOMALI/KOLOM_JENIS_ANOMALI, $fillable,
 * $casts, accessor getGeometryAttribute(), scope, relasi dataset()/upload(),
 * toAtributArray()/toGeoJsonFeature()) TANPA duplikasi kode.
 *
 * Satu-satunya perbedaan: nama tabelnya. Isolasi penyimpanan checker vs
 * validator terjadi karena ShpImportService meng-insert ke Model class yang
 * berbeda (ShpFeature vs kelas ini), BUKAN karena logika di dalam kelas ini.
 */
class ShpFeatureValidasi extends ShpFeature
{
    protected $table = 'shp_features_validasi';
}
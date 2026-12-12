<?php

namespace App\Models;

/**
 * Baris bidang dari SHP data lama yang diunggah sementara untuk menu
 * "Perbandingan Data Lama" (lihat migrasi create_shp_features_pembanding_table).
 *
 * Skema kolomnya = ShpFeature + (row_id, token, kantah_id, kedaluwarsa_pada),
 * jadi cukup meng-extend ShpFeature. Beda dengan ShpFeature, PK-nya `row_id`
 * (auto-increment); kolom `id` hanya penunjuk internal yang unik per file.
 */
class ShpFeaturePembanding extends ShpFeature
{
    protected $table = 'shp_features_pembanding';

    protected $primaryKey = 'row_id';

    public $incrementing = true;

    protected $keyType = 'int';
}

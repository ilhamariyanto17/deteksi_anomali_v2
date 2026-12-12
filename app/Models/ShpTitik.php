<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Titik pendukung (POINT) hasil impor SHP, mis. titik overlap/gap.
 * Kepemilikan kantah mengikuti project: dataset -> kantah_id.
 */
class ShpTitik extends Model
{
    use HasFactory;

    protected $table = 'shp_titik';

    protected $fillable = [
        'dataset_id', 'upload_id', 'tipe_data',
        'anomali_id', 'id_blok', 'id_persil_1', 'id_persil_2',
        'jenis', 'luas', 'perbaikan', 'lat', 'lng', 'atribut_lain',
    ];

    protected $casts = [
        'atribut_lain' => 'array',
        'luas' => 'float',
        'lat' => 'float',
        'lng' => 'float',
    ];

    public function dataset(): BelongsTo
    {
        return $this->belongsTo(ShpDataset::class, 'dataset_id');
    }

    public function upload(): BelongsTo
    {
        return $this->belongsTo(ShpUpload::class, 'upload_id');
    }
}
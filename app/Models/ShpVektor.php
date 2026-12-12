<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Vektor pendukung (LINE / PolyLine) hasil impor SHP. Kepemilikan kantah
 * mengikuti project: dataset -> kantah_id.
 */
class ShpVektor extends Model
{
    use HasFactory;

    protected $table = 'shp_vektor';

    protected $fillable = [
        'dataset_id', 'upload_id', 'tipe_data',
        'vp_id', 'id_blok', 'id_fitur', 'atribut_lain',
    ];

    protected $casts = [
        'atribut_lain' => 'array',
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
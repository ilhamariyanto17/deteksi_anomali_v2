<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class WilayahDesa extends Model
{
    protected $table = 'wilayah_desas';

    protected $fillable = ['kode', 'kecamatan_id', 'nama', 'lat', 'lng', 'koordinat_estimasi'];

    protected $casts = [
        'koordinat_estimasi' => 'boolean',
    ];

    public function kecamatan(): BelongsTo
    {
        return $this->belongsTo(WilayahKecamatan::class, 'kecamatan_id');
    }
}

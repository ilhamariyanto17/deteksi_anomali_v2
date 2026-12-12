<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class WilayahKecamatan extends Model
{
    protected $table = 'wilayah_kecamatans';

    protected $fillable = ['kode', 'kabupaten_kota_id', 'nama', 'lat', 'lng'];

    public function kabupatenKota(): BelongsTo
    {
        return $this->belongsTo(KabupatenKota::class, 'kabupaten_kota_id');
    }

    public function desa(): HasMany
    {
        return $this->hasMany(WilayahDesa::class, 'kecamatan_id');
    }
}

<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class WilayahProvinsi extends Model
{
    protected $table = 'wilayah_provinsis';

    protected $fillable = ['kode', 'nama', 'lat', 'lng'];

    public function kabupatenKota(): HasMany
    {
        return $this->hasMany(KabupatenKota::class, 'provinsi_id');
    }
}

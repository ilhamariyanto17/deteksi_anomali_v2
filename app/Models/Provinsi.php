<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Provinsi extends Model
{
    use HasFactory;

    protected $fillable = [
        'nama', 'kode', 'kode_bps', 'lat', 'lng', 'jumlah_kantor', 'total_bidang', 'total_anomali',
    ];

    public function kantorBpn(): HasMany
    {
        return $this->hasMany(KantorBpn::class);
    }

    /** Daftar Kabupaten/Kota resmi di provinsi ini (referensi wilayah administratif nasional). */
    public function kabupatenKota(): HasMany
    {
        return $this->hasMany(KabupatenKota::class);
    }
}

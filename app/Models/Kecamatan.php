<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Kecamatan extends Model
{
    use HasFactory;

    protected $fillable = [
        'nama', 'kabupaten', 'total_bidang', 'total_anomali',
        'skor_prioritas', 'trend', 'progres_persen', 'center_lat', 'center_lng',
    ];

    public function bidangTanah(): HasMany
    {
        return $this->hasMany(BidangTanah::class);
    }
}

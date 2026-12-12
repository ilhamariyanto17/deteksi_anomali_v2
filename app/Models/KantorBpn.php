<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class KantorBpn extends Model
{
    use HasFactory;

    protected $table = 'kantor_bpns';

    protected $fillable = [
        'provinsi_id', 'nama', 'kabupaten_kota', 'tipe', 'lat', 'lng',
        'total_bidang', 'total_anomali', 'persentase_anomali',
    ];

    public function provinsi(): BelongsTo
    {
        return $this->belongsTo(Provinsi::class);
    }
}

<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class RiwayatPerbaikan extends Model
{
    use HasFactory;

    protected $fillable = [
        'bidang_tanah_id', 'versi', 'luas_awal', 'luas_baru', 'selisih',
        'selisih_persen', 'jumlah_vertex', 'geometry', 'dibuat_oleh', 'keterangan',
    ];

    protected $casts = [
        'geometry' => 'array',
    ];

    public function bidangTanah(): BelongsTo
    {
        return $this->belongsTo(BidangTanah::class);
    }
}

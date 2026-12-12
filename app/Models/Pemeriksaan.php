<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Pemeriksaan extends Model
{
    use HasFactory;

    protected $fillable = [
        'bidang_tanah_id', 'keputusan_operator', 'catatan',
        'diperiksa_oleh', 'tanggal_pemeriksaan',
    ];

    protected $casts = [
        'tanggal_pemeriksaan' => 'datetime',
    ];

    public function bidangTanah(): BelongsTo
    {
        return $this->belongsTo(BidangTanah::class);
    }
}

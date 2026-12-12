<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Anomali extends Model
{
    use HasFactory;

    protected $table = 'anomalis';

    protected $fillable = [
        'bidang_tanah_id', 'jenis_anomali_id', 'tingkat_keparahan',
        'luas_overlap', 'catatan_deteksi_ai', 'rekomendasi', 'status',
    ];

    public function bidangTanah(): BelongsTo
    {
        return $this->belongsTo(BidangTanah::class);
    }

    public function jenisAnomali(): BelongsTo
    {
        return $this->belongsTo(JenisAnomali::class);
    }
}

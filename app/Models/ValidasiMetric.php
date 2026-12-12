<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ValidasiMetric extends Model
{
    protected $fillable = [
        'validasi_session_id', 'tingkat_1', 'tingkat_2',
        'jaccard_tp', 'per_jenis_lapangan', 'detail_csv_path',
    ];

    protected $casts = [
        'tingkat_1'          => 'array',
        'tingkat_2'          => 'array',
        'jaccard_tp'         => 'array',
        'per_jenis_lapangan' => 'array',
    ];

    public function session(): BelongsTo
    {
        return $this->belongsTo(ValidasiSession::class, 'validasi_session_id');
    }
}

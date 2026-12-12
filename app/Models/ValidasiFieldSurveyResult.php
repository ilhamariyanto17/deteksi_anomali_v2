<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ValidasiFieldSurveyResult extends Model
{
    protected $fillable = [
        'sample_point_id', 'jenis_anomali_dikonfirmasi',
        'status_lapangan', 'surveyor', 'catatan', 'foto_path',
    ];

    public function samplePoint(): BelongsTo
    {
        return $this->belongsTo(ValidasiSamplePoint::class, 'sample_point_id');
    }
}

<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class ValidasiSamplePoint extends Model
{
    protected $fillable = [
        'validasi_session_id', 'nib', 'strata_asal',
        'jenis_anomali_diklaim', 'status_survei', 'geometry',
    ];

    protected $casts = [
        'jenis_anomali_diklaim' => 'array',
        'geometry'              => 'array',
    ];

    public function session(): BelongsTo
    {
        return $this->belongsTo(ValidasiSession::class, 'validasi_session_id');
    }

    public function surveyResults(): HasMany
    {
        return $this->hasMany(ValidasiFieldSurveyResult::class, 'sample_point_id');
    }
}

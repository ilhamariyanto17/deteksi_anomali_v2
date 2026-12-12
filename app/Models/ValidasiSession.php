<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;

class ValidasiSession extends Model
{
    protected $fillable = [
        'nama_wilayah', 'metode', 'mode_analisis',
        'confidence_level', 'margin_of_error',
        'plugin_file_path', 'manual_file_path', 'survey_file_path',
        'status', 'error_message', 'user_id',
    ];

    public function strata(): HasMany
    {
        return $this->hasMany(ValidasiStrata::class);
    }

    public function metrics(): HasOne
    {
        return $this->hasOne(ValidasiMetric::class);
    }

    public function samplePoints(): HasMany
    {
        return $this->hasMany(ValidasiSamplePoint::class);
    }
}

<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ValidasiStrata extends Model
{
    protected $fillable = ['validasi_session_id', 'nama_strata', 'populasi_n', 'sampel_n'];

    public function session(): BelongsTo
    {
        return $this->belongsTo(ValidasiSession::class, 'validasi_session_id');
    }
}

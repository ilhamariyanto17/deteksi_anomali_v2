<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class PenilaianLapangan extends Model
{
    protected $table = 'penilaian_lapangan';

    protected $fillable = [
        'titik_id', 'batch_id', 'surveyor_id', 'jenis', 'feature_id', 'status', 'titik_batas',
        'akurasi', 'pdop', 'batas_fisik', 'dx_m', 'dy_m', 'letak_adm', 'desa_lapangan',
        'dikonfirmasi_aparat', 'penyebab', 'foto', 'catatan', 'durasi_detik', 'dimulai_pada', 'disimpan_pada',
    ];

    protected function casts(): array
    {
        return [
            'titik_batas' => 'array',
            'foto' => 'array',
            'pdop' => 'float',
            'dx_m' => 'float',
            'dy_m' => 'float',
            'dikonfirmasi_aparat' => 'boolean',
            'durasi_detik' => 'integer',
            'dimulai_pada' => 'datetime',
            'disimpan_pada' => 'datetime',
        ];
    }

    public function titik(): BelongsTo
    {
        return $this->belongsTo(TitikLapangan::class, 'titik_id');
    }

    public function surveyor(): BelongsTo
    {
        return $this->belongsTo(User::class, 'surveyor_id');
    }
}

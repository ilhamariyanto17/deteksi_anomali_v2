<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasOne;

/**
 * Item antrian Survei Lapangan. `sumber` ('kontrol') hanya boleh dibaca
 * validator/admin di halaman hasil; sembunyikan dari endpoint penilai.
 */
class TitikLapangan extends Model
{
    protected $table = 'titik_lapangan';

    public $incrementing = false;

    protected $keyType = 'string';

    protected $fillable = [
        'id', 'batch_id', 'feature_id', 'dataset_id', 'kantah_id', 'nib', 'desa', 'kecamatan',
        'lat', 'lon', 'sumber', 'jenis_tampil', 'surveyor_id', 'urutan', 'status_antrian', 'mulai_pada',
    ];

    protected $hidden = ['sumber'];

    protected function casts(): array
    {
        return [
            'lat' => 'float',
            'lon' => 'float',
            'mulai_pada' => 'datetime',
        ];
    }

    public function batch(): BelongsTo
    {
        return $this->belongsTo(SamplingBatch::class, 'batch_id');
    }

    public function surveyor(): BelongsTo
    {
        return $this->belongsTo(User::class, 'surveyor_id');
    }

    public function kantah(): BelongsTo
    {
        return $this->belongsTo(Kantah::class);
    }

    public function penilaian(): HasOne
    {
        return $this->hasOne(PenilaianLapangan::class, 'titik_id');
    }

    public function getIsKontrolAttribute(): bool
    {
        return ($this->attributes['sumber'] ?? null) === 'kontrol';
    }
}

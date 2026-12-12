<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Temuan tambahan penilai pada bidang tetangga (spesifikasi v0.5, A.5). PK string TT-001, TT-002, ...
 * Bukan bagian sampel acak: tidak masuk tingkat konfirmasi, Wilson CI, maupun kappa.
 */
class TemuanTambahan extends Model
{
    protected $table = 'temuan_tambahan';

    public $incrementing = false;

    protected $keyType = 'string';

    protected $fillable = [
        'id', 'nib', 'lat', 'lon', 'jenis_anomali', 'keputusan', 'keyakinan', 'komentar', 'penilai_id',
        'klaim_asal_id', 'batch_id', 'kantah_id', 'sumber', 'sudah_terdeteksi', 'status_usulan',
        'keputusan_usulan', 'titik_lapangan_id',
    ];

    protected function casts(): array
    {
        return [
            'lat' => 'float',
            'lon' => 'float',
            'keyakinan' => 'integer',
            'sudah_terdeteksi' => 'boolean',
            'keputusan_usulan' => 'array',
        ];
    }

    public function penilai(): BelongsTo
    {
        return $this->belongsTo(User::class, 'penilai_id');
    }
}

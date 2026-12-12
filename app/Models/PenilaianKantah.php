<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class PenilaianKantah extends Model
{
    protected $table = 'penilaian_kantah';

    protected $fillable = [
        'penugasan_id', 'batch_id', 'feature_id', 'jenis', 'penilai_id', 'keputusan', 'penyebab',
        'keyakinan', 'komentar', 'penanganan_penilai', 'durasi_detik', 'ditandai_cepat', 'dimulai_pada', 'disimpan_pada',
    ];

    protected function casts(): array
    {
        return [
            'keyakinan' => 'integer',
            'durasi_detik' => 'integer',
            'ditandai_cepat' => 'boolean',
            'dimulai_pada' => 'datetime',
            'disimpan_pada' => 'datetime',
        ];
    }

    public function penugasan(): BelongsTo
    {
        return $this->belongsTo(PenugasanPenilaian::class, 'penugasan_id');
    }

    public function penilai(): BelongsTo
    {
        return $this->belongsTo(User::class, 'penilai_id');
    }
}

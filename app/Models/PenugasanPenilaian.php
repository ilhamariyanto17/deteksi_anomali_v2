<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasOne;

/**
 * Satu klaim (bidang × jenis anomali) yang ditugaskan ke satu penilai Kantah.
 * `is_kontrol` dan `is_ganda` WAJIB tetap di sisi server: jangan pernah
 * di-serialize ke endpoint penilai (lihat $hidden sebagai pengaman kedua).
 */
class PenugasanPenilaian extends Model
{
    protected $table = 'penugasan_penilaian';

    protected $fillable = [
        'batch_id', 'feature_id', 'dataset_id', 'kantah_id', 'nib', 'desa', 'kecamatan',
        'jenis', 'is_kontrol', 'is_ganda', 'grup_klaim', 'penilai_id', 'urutan',
        'status_antrian', 'mulai_pada', 'selesai_pada', 'durasi_detik',
    ];

    protected $hidden = ['is_kontrol', 'is_ganda', 'grup_klaim'];

    protected function casts(): array
    {
        return [
            'is_kontrol' => 'boolean',
            'is_ganda' => 'boolean',
            'mulai_pada' => 'datetime',
            'selesai_pada' => 'datetime',
            'durasi_detik' => 'integer',
        ];
    }

    /** ID klaim yang tampil di API/UI, mis. K-1000. */
    public function getKodeAttribute(): string
    {
        return 'K-'.$this->id;
    }

    /** Kebalikan dari kode: "K-1000" => 1000 (null bila format salah). */
    public static function idDariKode(string $kode): ?int
    {
        return preg_match('/^K-(\d+)$/', $kode, $m) ? (int) $m[1] : null;
    }

    public function batch(): BelongsTo
    {
        return $this->belongsTo(SamplingBatch::class, 'batch_id');
    }

    public function penilai(): BelongsTo
    {
        return $this->belongsTo(User::class, 'penilai_id');
    }

    public function kantah(): BelongsTo
    {
        return $this->belongsTo(Kantah::class);
    }

    public function penilaian(): HasOne
    {
        return $this->hasOne(PenilaianKantah::class, 'penugasan_id');
    }
}

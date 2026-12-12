<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Satu baris riwayat perbandingan menu "Validator" (Project A/checker vs
 * Project B/validator) — lihat ValidatorController::analitik() (tempat
 * baris ini dibuat) & ValidatorController::riwayat()/riwayatShow() (tempat
 * baris ini dibaca kembali untuk tombol "Riwayat Validasi" di UI).
 */
class ValidasiRiwayat extends Model
{
    protected $fillable = [
        'kantah_id', 'user_id',
        'dataset_a_id', 'dataset_b_id',
        'kode_a', 'nama_a', 'wilayah_a',
        'kode_b', 'nama_b', 'wilayah_b',
        'ambang_geometri',
        'ringkasan', 'analitik',
        'overall_accuracy', 'persentase_kesesuaian',
        'total_kasus', 'total_benar', 'total_salah',
    ];

    protected $casts = [
        'ringkasan' => 'array',
        'analitik' => 'array',
        'ambang_geometri' => 'float',
        'overall_accuracy' => 'float',
        'persentase_kesesuaian' => 'float',
    ];

    public function kantah(): BelongsTo
    {
        return $this->belongsTo(Kantah::class);
    }

    public function datasetA(): BelongsTo
    {
        return $this->belongsTo(ShpDataset::class, 'dataset_a_id');
    }

    public function datasetB(): BelongsTo
    {
        return $this->belongsTo(ShpDataset::class, 'dataset_b_id');
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
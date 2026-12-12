<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class ShpUpload extends Model
{
    use HasFactory;

    protected $fillable = [
        'dataset_id', 'nama_file_asli', 'path_zip', 'ukuran_bytes', 'crs_asal',
        'status', 'pesan_error', 'jumlah_fitur', 'jumlah_anomali',
        'diunggah_oleh', 'diunggah_pada', 'tipe_data', 'jenis_geometri',
    ];

    protected $casts = [
        'diunggah_pada' => 'datetime',
    ];

    public function dataset(): BelongsTo
    {
        return $this->belongsTo(ShpDataset::class, 'dataset_id');
    }

    /** Fitur hasil upload ini kalau tipe_data = 'checker' (tabel shp_features). */
    public function features(): HasMany
    {
        return $this->hasMany(ShpFeature::class, 'upload_id');
    }

    /** Fitur hasil upload ini kalau tipe_data = 'validator' (tabel shp_features_validasi). */
    public function featuresValidasi(): HasMany
    {
        return $this->hasMany(ShpFeatureValidasi::class, 'upload_id');
    }

    /** Persil hasil upload ini kalau tipe_data = 'cleansing' (tabel shp_persil_cleansing). */
    public function persilCleansing(): HasMany
    {
        return $this->hasMany(ShpPersilCleansing::class, 'upload_id');
    }

    /** Titik pendukung (POINT) hasil upload ini kalau jenis_geometri = 'point' (tabel shp_titik). */
    public function titik(): HasMany
    {
        return $this->hasMany(ShpTitik::class, 'upload_id');
    }

    /** Vektor pendukung (LINE) hasil upload ini kalau jenis_geometri = 'line' (tabel shp_vektor). */
    public function vektor(): HasMany
    {
        return $this->hasMany(ShpVektor::class, 'upload_id');
    }
}
<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Facades\Storage;

/**
 * Satu hasil "Validasi dengan hasil ArcGIS" yang disimpan (lihat ValidasiArcgisRiwayatController).
 * Snapshot datanya ada di berkas `path_data` (disk local); baris ini hanya metadata + ringkasan.
 */
class ValidasiArcgisRiwayat extends Model
{
    protected $table = 'validasi_arcgis_riwayat';

    protected $fillable = [
        'kantah_id', 'user_id', 'judul', 'mode_sumber', 'dataset_kode', 'sumber',
        'nama_berkas_1', 'nama_berkas_2', 'jumlah_persil_1', 'jumlah_persil_2', 'pasang',
        'ringkasan', 'pasangan', 'path_data', 'gzip', 'ukuran_bytes',
    ];

    protected $casts = [
        'ringkasan' => 'array',
        'pasangan' => 'array',
        'gzip' => 'boolean',
    ];

    protected static function booted(): void
    {
        // Berkas snapshot ikut terhapus bersama barisnya.
        static::deleted(function (self $r) {
            if ($r->path_data) {
                Storage::disk('local')->delete($r->path_data);
            }
        });
    }

    public function kantah(): BelongsTo
    {
        return $this->belongsTo(Kantah::class);
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}

<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;

class BidangTanah extends Model
{
    use HasFactory;

    protected $fillable = [
        'nib', 'desa_kelurahan', 'kecamatan_id', 'luas_su', 'luas_geometri',
        'selisih_luas', 'selisih_persen', 'jenis_hak', 'no_hak', 'pemilik',
        'status_anomali', 'tingkat_keparahan', 'status_pemeriksaan', 'status_progres',
        'center_lat', 'center_lng', 'geometry', 'geometry_su', 'jumlah_vertex',
        'diperiksa_oleh', 'tgl_update',
    ];

    protected $casts = [
        'geometry'    => 'array',
        'geometry_su' => 'array',
        'tgl_update'  => 'date',
    ];

    public function kecamatan(): BelongsTo
    {
        return $this->belongsTo(Kecamatan::class);
    }

    public function anomalis(): HasMany
    {
        return $this->hasMany(Anomali::class);
    }

    public function pemeriksaan(): HasOne
    {
        return $this->hasOne(Pemeriksaan::class)->latestOfMany();
    }

    public function riwayatPerbaikan(): HasMany
    {
        return $this->hasMany(RiwayatPerbaikan::class)->orderByDesc('created_at');
    }
}

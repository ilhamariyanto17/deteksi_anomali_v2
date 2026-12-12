<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Kantah extends Model
{
    use HasFactory;

    protected $table = 'kantah';

    protected $fillable = ['kode', 'nama', 'wilayah', 'provinsi_id', 'kabupaten_kota_id'];

    public function users(): HasMany
    {
        return $this->hasMany(User::class);
    }

    public function datasets(): HasMany
    {
        return $this->hasMany(ShpDataset::class);
    }

    /** Provinsi wilayah kerja default kantah ini (referensi nasional, lihat WilayahProvinsi). */
    public function provinsi(): BelongsTo
    {
        return $this->belongsTo(WilayahProvinsi::class, 'provinsi_id');
    }

    /** Kabupaten/Kota wilayah kerja default kantah ini — dipakai mengunci filter wilayah di halaman Peta admin. */
    public function kabupatenKota(): BelongsTo
    {
        return $this->belongsTo(KabupatenKota::class, 'kabupaten_kota_id');
    }
}
<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class JenisAnomali extends Model
{
    use HasFactory;

    protected $fillable = [
        'nama', 'kode', 'deskripsi', 'warna', 'bobot', 'jumlah', 'persentase', 'aktif',
    ];

    protected $casts = [
        'aktif' => 'boolean',
    ];

    public function anomalis(): HasMany
    {
        return $this->hasMany(Anomali::class);
    }
}

<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class TrendAnomaliBulanan extends Model
{
    use HasFactory;

    protected $table = 'trend_anomali_bulanans';

    protected $fillable = ['bulan', 'tahun', 'jumlah', 'urutan'];
}

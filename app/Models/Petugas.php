<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class Petugas extends Model
{
    use HasFactory;

    protected $table = 'petugas';

    protected $fillable = [
        'nama', 'jabatan', 'kantor', 'tugas', 'selesai',
        'dalam_proses', 'belum_dikerjakan', 'produktivitas',
    ];
}

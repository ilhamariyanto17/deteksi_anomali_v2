<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Laravel\Sanctum\HasApiTokens;

class User extends Authenticatable
{
    use HasApiTokens, HasFactory, Notifiable;

    protected $fillable = [
        'name', 'username', 'email', 'password', 'role', 'kantah_id', 'type', 'peran', 'is_active',
    ];

    protected $hidden = [
        'password', 'remember_token',
    ];

    protected function casts(): array
    {
        return [
            'password' => 'hashed',
            'is_active' => 'boolean',
        ];
    }

    public function kantah(): BelongsTo
    {
        return $this->belongsTo(Kantah::class);
    }

    public function isAdmin(): bool
    {
        return $this->role === 'admin';
    }

    /**
     * `type` (admin | checker | validator | operator) mengatur MENU/alur kerja setelah
     * login — dimensi TERPISAH dari `role`/`isAdmin()` di atas yang mengatur
     * isolasi data per kantah. Jangan pakai method ini untuk keputusan
     * scoping data (tetap pakai isAdmin()/kantah_id untuk itu).
     */
    /**
     * `peran` (kini hanya admin; validator dikenali dari `type`) mengatur akses modul
     * Penilaian Ahli Kantah & Survei Lapangan. role=admin selalu dianggap
     * berperan admin (superuser), tanpa harus mengisi kolom `peran`.
     */
    public function peranEfektif(): ?string
    {
        return $this->isAdmin() ? 'admin' : $this->peran;
    }

    /** True bila user admin, atau perannya salah satu dari daftar. */
    public function punyaPeran(string ...$peran): bool
    {
        return $this->isAdmin() || in_array($this->peran, $peran, true);
    }

    public function isChecker(): bool
    {
        return $this->type === 'checker';
    }

    public function isValidator(): bool
    {
        return $this->type === 'validator';
    }

    /**
     * Operator modul PARADIGM-A (Gate 0 & deteksi anomali lewat layanan FastAPI).
     * Admin (role=admin) tetap boleh mengakses modul itu, tetapi lewat isAdmin().
     */
    public function isOperator(): bool
    {
        return $this->type === 'operator';
    }

    /**
     * Data yang ditampilkan setelah login / lewat GET /me — SENGAJA tidak
     * memakai $this->toArray() langsung supaya kolom sensitif (password,
     * remember_token) tidak pernah ikut ter-serialize meski suatu saat
     * $hidden lupa disesuaikan.
     */
    public function toProfilArray(): array
    {
        return [
            'id' => $this->id,
            'name' => $this->name,
            'username' => $this->username,
            'role' => $this->role,
            'type' => $this->type,
            'peran' => $this->peranEfektif(),
            'is_active' => $this->is_active,
            'kantah' => $this->kantah ? [
                'id' => $this->kantah->id,
                'kode' => $this->kantah->kode,
                'nama' => $this->kantah->nama,
                'wilayah' => $this->kantah->wilayah,
            ] : null,
        ];
    }
}
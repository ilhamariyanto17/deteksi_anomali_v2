<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Facades\DB;

/**
 * Konfigurasi sampel (langkah 2) — tabel sampling_batch. PK berupa string, mis. KTH-20261022-001.
 *
 * Status hanya dua: `draft` (hasil duplikasi, belum menghasilkan sampel) dan `siap` (sudah punya sampel). Tidak ada lagi
 * satu seed "aktif" yang dipakai bersama: seed yang sedang dikerjakan disimpan PER PENGGUNA di `sampling_batch_pilihan`
 * (satu per metode), jadi beberapa validator di Kantah yang sama dapat mengerjakan seed berbeda secara bersamaan.
 * Seed milik Kantah terlihat oleh semua validator Kantah itu.
 */
class SamplingBatch extends Model
{
    protected $table = 'sampling_batch';

    public $incrementing = false;

    protected $keyType = 'string';

    protected $fillable = [
        'id', 'metode', 'kantah_id', 'pemilik_id', 'seed', 'target', 'proporsi_kontrol', 'jumlah_kontrol', 'proporsi_ganda',
        'impor_ragu_kantah', 'klaster', 'strata', 'project_ids', 'status', 'dibuat_oleh', 'nama', 'asal_id', 'impor_usulan_kantah',
    ];

    protected function casts(): array
    {
        return [
            'seed' => 'integer',
            'target' => 'array',
            'strata' => 'array',
            'project_ids' => 'array',
            'proporsi_kontrol' => 'float',
            'proporsi_ganda' => 'float',
            'jumlah_kontrol' => 'integer',
            'impor_ragu_kantah' => 'boolean',
        ];
    }

    public function pembuat(): BelongsTo
    {
        return $this->belongsTo(User::class, 'dibuat_oleh');
    }

    /** Batch asal bila ini hasil duplikasi (draf). */
    public function asal(): BelongsTo
    {
        return $this->belongsTo(self::class, 'asal_id');
    }

    public function penugasan(): HasMany
    {
        return $this->hasMany(PenugasanPenilaian::class, 'batch_id');
    }

    public function titik(): HasMany
    {
        return $this->hasMany(TitikLapangan::class, 'batch_id');
    }

    public function log(): HasMany
    {
        return $this->hasMany(SamplingBatchLog::class, 'batch_id');
    }

    /**
     * Seed yang sedang dikerjakan pengguna ini (pilihannya sendiri), atau null bila belum memilih / seed pilihannya
     * sudah dihapus atau tidak lagi terlihat. Tidak ada seed "aktif" bersama dan tidak ada tebakan seed terbaru:
     * pengguna yang belum memilih diminta memilih atau membuat seed.
     */
    public static function terpilihUntuk(string $metode, ?User $u = null): ?self
    {
        if (! $u) {
            return null;
        }
        $id = DB::table('sampling_batch_pilihan')->where('user_id', $u->id)->where('metode', $metode)->value('batch_id');
        if (! $id) {
            return null;
        }

        return static::query()->siap()->where('metode', $metode)->terlihatBagi($u)->whereKey($id)->first();
    }

    /** Jadikan $batchId seed yang dikerjakan $u untuk $metode. Tidak menyentuh seed lain atau pilihan pengguna lain. */
    public static function pilih(User $u, string $metode, string $batchId): void
    {
        $sekarang = now();
        DB::table('sampling_batch_pilihan')->upsert(
            [['user_id' => $u->id, 'metode' => $metode, 'batch_id' => $batchId, 'created_at' => $sekarang, 'updated_at' => $sekarang]],
            ['user_id', 'metode'],
            ['batch_id', 'updated_at'],
        );
    }

    /** Jumlah pengguna lain (selain $kecuali) yang sedang mengerjakan batch ini. */
    public function jumlahPemilihLain(?int $kecuali = null): int
    {
        return (int) DB::table('sampling_batch_pilihan')->where('batch_id', $this->id)
            ->when($kecuali !== null, fn ($q) => $q->where('user_id', '<>', $kecuali))->count();
    }

    /** Admin melihat semua batch; non-admin hanya batch Kantah-nya dan batch global buatan admin. */
    public function scopeTerlihatBagi($query, ?User $u)
    {
        if (! $u || $u->isAdmin()) {
            return $query;
        }

        return $query->where(fn ($w) => $w->where('kantah_id', (int) ($u->kantah_id ?? -1))->orWhereNull('kantah_id'));
    }

    /** Batch yang sudah punya sampel (bukan draf). Nilai lama aktif/tersimpan/arsip juga dianggap siap. */
    public function scopeSiap($query)
    {
        return $query->where('status', '<>', 'draft');
    }
}

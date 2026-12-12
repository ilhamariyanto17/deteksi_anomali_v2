<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * Seed Penilaian Kantah yang dibuat validator SEBELUM kolom pemilik_id ada masih berstatus "bersama"
 * (pemilik_id NULL), sehingga "Lanjutkan" pada seed validator lain tetap meminta pindah seed.
 * Di sini tiap seed milik Kantah yang dibuat oleh non-admin dijadikan seed pribadi pembuatnya:
 * seed aktif tiap validator berjalan bersamaan dan "Lanjutkan" hanya menukar seed milik validator itu sendiri.
 *
 * Tidak disentuh: seed buatan admin (batch global), seed tanpa pembuat, dan seed lapangan.
 * Penugasan/penilaian yang sudah ada tidak diubah; pembuat seed tetap dapat mengerjakan klaim yang semula
 * dibagikan ke validator lain (ambil alih di Kantah yang sama).
 */
return new class extends Migration
{
    public function up(): void
    {
        DB::table('sampling_batch')
            ->where('metode', 'kantah')
            ->whereNotNull('kantah_id')
            ->whereNull('pemilik_id')
            ->whereIn('dibuat_oleh', DB::table('users')->where('type', 'validator')->where(fn ($q) => $q->whereNull('role')->orWhere('role', '<>', 'admin'))->select('id'))
            ->update(['pemilik_id' => DB::raw('dibuat_oleh')]);
    }

    public function down(): void
    {
        DB::table('sampling_batch')->where('metode', 'kantah')->whereColumn('pemilik_id', 'dibuat_oleh')->update(['pemilik_id' => null]);
    }
};

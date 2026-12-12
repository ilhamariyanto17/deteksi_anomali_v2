<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Seed dipilih PER PENGGUNA, bukan satu seed "aktif" untuk semua orang.
 *
 * Sebelumnya `sampling_batch.status = 'aktif'` hanya boleh satu per cakupan: memuat atau menyimpan seed baru menonaktifkan
 * seed yang lain, sehingga validator lain di Kantah yang sama ikut berpindah seed. Sekarang:
 *  - tabel `sampling_batch_pilihan` menyimpan seed yang sedang dikerjakan tiap pengguna (satu per metode);
 *  - `sampling_batch.status` hanya `draft` (belum punya sampel) atau `siap` (sudah punya sampel). Nilai lama
 *    `aktif` / `tersimpan` / `arsip` dijadikan `siap`.
 *
 * Agar tidak ada yang kehilangan antriannya, seed yang dulu "aktif" dijadikan pilihan awal pengguna yang dulu melihatnya:
 * batch global -> semua pengguna (admin dan Kantah), lalu batch Kantah -> validator Kantah itu (menimpa batch global),
 * lalu seed pribadi (pemilik_id) -> pemiliknya saja (menimpa keduanya).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('sampling_batch_pilihan', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained('users')->cascadeOnDelete();
            $table->string('metode', 10);
            $table->string('batch_id', 30);
            $table->foreign('batch_id')->references('id')->on('sampling_batch')->cascadeOnDelete();
            $table->timestamps();

            $table->unique(['user_id', 'metode']);
            $table->index('batch_id');
        });

        $this->isiPilihanAwal();

        DB::table('sampling_batch')->whereIn('status', ['aktif', 'tersimpan', 'arsip'])->update(['status' => 'siap']);
    }

    public function down(): void
    {
        // Pulihkan satu seed "aktif" per cakupan (metode, Kantah, pemilik): seed pilihan terbaru; selebihnya "tersimpan".
        $dipilih = DB::table('sampling_batch_pilihan')->pluck('batch_id')->unique()->all();
        DB::table('sampling_batch')->where('status', 'siap')->update(['status' => 'tersimpan']);

        $terbaru = [];
        foreach (DB::table('sampling_batch')->whereIn('id', $dipilih)->orderBy('created_at')->orderBy('id')->get(['id', 'metode', 'kantah_id', 'pemilik_id']) as $b) {
            $terbaru[$b->metode.'|'.($b->kantah_id ?? '-').'|'.($b->pemilik_id ?? '-')] = $b->id; // yang paling baru menimpa
        }
        if ($terbaru !== []) {
            DB::table('sampling_batch')->whereIn('id', array_values($terbaru))->update(['status' => 'aktif']);
        }

        Schema::dropIfExists('sampling_batch_pilihan');
    }

    /** Salin "seed aktif" lama menjadi pilihan awal pengguna. */
    private function isiPilihanAwal(): void
    {
        $aktif = DB::table('sampling_batch')->where('status', 'aktif')->get(['id', 'metode', 'kantah_id', 'pemilik_id']);
        if ($aktif->isEmpty()) {
            return;
        }

        // Urutan penerapan: global -> Kantah bersama -> pribadi. Yang lebih spesifik menimpa yang lebih umum.
        $tingkat = fn ($b) => $b->pemilik_id !== null ? 2 : ($b->kantah_id !== null ? 1 : 0);
        $sekarang = now();

        foreach ($aktif->sortBy($tingkat) as $b) {
            $pengguna = DB::table('users');
            if ($b->pemilik_id !== null) {
                $pengguna->where('id', $b->pemilik_id);
            } elseif ($b->kantah_id !== null) {
                $pengguna->where('kantah_id', $b->kantah_id)->where(fn ($w) => $w->whereNull('role')->orWhere('role', '<>', 'admin'));
            } // batch global: semua pengguna (admin dan pengguna Kantah)

            foreach ($pengguna->pluck('id') as $uid) {
                DB::table('sampling_batch_pilihan')->upsert(
                    [['user_id' => $uid, 'metode' => $b->metode, 'batch_id' => $b->id, 'created_at' => $sekarang, 'updated_at' => $sekarang]],
                    ['user_id', 'metode'],
                    ['batch_id', 'updated_at'],
                );
            }
        }
    }
};

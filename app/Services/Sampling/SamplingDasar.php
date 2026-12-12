<?php

namespace App\Services\Sampling;

use App\Models\SamplingBatch;
use App\Models\User;
use App\Support\Sampling\SamplingGagal;

/** Bagian yang dipakai bersama sampling Kantah dan sampling Lapangan. */
abstract class SamplingDasar
{
    public function __construct(protected PopulasiBidang $populasi) {}

    /** ID batch berikutnya, mis. KTH-20261022-001 (urut per awalan per hari). */
    protected function idBatchBerikutnya(string $awalan): string
    {
        $prefiks = $awalan.'-'.now()->format('Ymd').'-';
        $terakhir = SamplingBatch::query()->where('id', 'like', $prefiks.'%')->orderByDesc('id')->value('id');
        $urut = $terakhir ? ((int) substr($terakhir, -3)) + 1 : 1;

        return $prefiks.str_pad((string) $urut, 3, '0', STR_PAD_LEFT);
    }

    /**
     * Pengguna aktif yang menjadi penilai = SEMUA validator aktif (users.type = 'validator'), urut id.
     * Bila $idEksplisit diberikan, semuanya harus validator aktif (selain itu ditolak).
     *
     * @param  int[]|null  $idEksplisit
     * @return array<int,string> id => nama
     */
    protected function daftarPengguna(string $peran, ?array $idEksplisit, ?int $kantahId = null): array
    {
        // Semua validator aktif adalah penilai untuk kedua modul; tidak ada peran khusus lagi.
        $q = User::query()->where('is_active', true)->where('type', 'validator');
        if ($idEksplisit !== null) {
            $q->whereIn('id', $idEksplisit);
        }
        if ($kantahId !== null) {
            $q->where('kantah_id', $kantahId); // batch milik satu Kantah hanya ditugaskan ke pengguna Kantah itu
        }
        $hasil = $q->orderBy('id')->pluck('name', 'id')->all();

        if ($idEksplisit !== null && count($hasil) !== count(array_unique($idEksplisit))) {
            throw new SamplingGagal("Ada pengguna yang dipilih bukan validator aktif.", 422);
        }

        return $hasil;
    }

    /**
     * Jadikan batch yang baru disimpan sebagai seed yang dikerjakan pembuatnya. Seed lain (milik siapa pun, termasuk
     * pembuatnya sendiri sebelumnya) tidak diubah: tidak ada lagi satu seed "aktif" yang menggantikan yang lain.
     */
    protected function pilihkanUntuk(?User $pengguna, string $metode, string $batchId): void
    {
        if ($pengguna) {
            SamplingBatch::pilih($pengguna, $metode, $batchId);
        }
    }

    /** Draf (hasil duplikasi) yang akan dijadikan batch nyata lewat penyimpanan konfigurasi; null bila tanpa draf. */
    protected function ambilDraf(?string $draftId, string $metode, ?int $kantahId): ?SamplingBatch
    {
        if ($draftId === null || $draftId === '') {
            return null;
        }
        $d = SamplingBatch::query()->whereKey($draftId)->where('metode', $metode)->lockForUpdate()->first();
        $kantahDraf = $d?->kantah_id === null ? null : (int) $d->kantah_id;
        if (! $d || $d->status !== 'draft' || $kantahDraf !== $kantahId) {
            throw new SamplingGagal('Draf seed tidak ditemukan, sudah dipakai, atau bukan milik cakupan Anda.', 404);
        }

        return $d;
    }

    /** Simpan batch: memperbarui draf bila ada, bila tidak membuat baris baru. */
    protected function simpanBatch(?SamplingBatch $draf, string $batchId, array $atribut): void
    {
        if ($draf) {
            $draf->update($atribut);

            return;
        }
        SamplingBatch::create(['id' => $batchId] + $atribut);
    }

    /** Hitung pembulatan jumlah dari proporsi (round half up), tidak negatif. */
    protected function dariProporsi(int $dasar, float $proporsi): int
    {
        return max(0, (int) round($dasar * $proporsi));
    }
}

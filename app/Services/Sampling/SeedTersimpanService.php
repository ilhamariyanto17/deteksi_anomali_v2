<?php

namespace App\Services\Sampling;

use App\Models\PenugasanPenilaian;
use App\Models\SamplingBatch;
use App\Models\SamplingBatchLog;
use App\Models\TemuanTambahan;
use App\Models\TitikLapangan;
use App\Models\User;
use App\Support\JenisPenilaian;
use App\Support\Sampling\SamplingGagal;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

/**
 * Seed/Job tersimpan (spesifikasi v0.5, A.7). Hanya validator & admin yang sampai ke sini (middleware).
 * Non-admin hanya melihat/memilih/menduplikasi seed milik Kantah-nya (terlihat oleh SEMUA validator Kantah itu); admin semua.
 *
 * Tidak ada satu seed "aktif" bersama. Tiap pengguna memilih seed yang ia kerjakan (sampling_batch_pilihan), sehingga
 * beberapa validator di Kantah yang sama dapat mengerjakan seed berbeda, atau seed yang sama, tanpa saling memengaruhi.
 *
 *  - daftar    : nama, seed, tanggal, pembuat, jumlah sampel, progres, dan penanda seed yang sedang dikerjakan pengguna
 *  - detail    : konfigurasi + contoh sampel (pratinjau) sebelum dipilih
 *  - muat      : pilih seed ini untuk pengguna yang memanggil; seed lain dan pilihan pengguna lain tidak berubah
 *  - duplikasi : salin konfigurasi menjadi draf yang dapat diubah, lalu disimpan lewat POST /api/sampling (draft_id)
 *  - data      : isi seed berhalaman (klaim/titik, tanpa penanda kontrol/ganda) untuk menu "Lihat data"
 *  - hapus     : hapus seed yang belum punya hasil (tanpa item selesai/ragu, penilaian, atau temuan tambahan) dan tidak
 *                sedang dikerjakan pengguna lain
 */
class SeedTersimpanService extends SamplingDasar
{
    private const CONTOH = 10;

    /** @return array<int,array<string,mixed>> */
    public function daftar(User $u, string $metode): array
    {
        $batch = $this->kueri($u)->where('metode', $metode)->with('pembuat:id,name,username')
            ->orderByDesc('created_at')->orderByDesc('id')->get();

        // Satu query agregat per tabel (bukan 2 COUNT per seed): daftar tidak lagi melambat seiring jumlah seed/baris.
        $hitung = $this->hitungBanyak($batch->pluck('id')->all(), $metode);
        $dipilih = SamplingBatch::terpilihUntuk($metode, $u)?->id;
        $pemilihLain = $this->pemilihLain($batch->pluck('id')->all(), $u);

        // Seed yang sedang dikerjakan pengguna di paling atas, lalu draf, lalu yang lain (terbaru dulu; sort stabil).
        return $batch
            ->sortBy(fn (SamplingBatch $b) => $b->id === $dipilih ? 0 : ($b->status === 'draft' ? 1 : 2))
            ->map(fn (SamplingBatch $b) => $this->ringkas($b, $hitung[$b->id] ?? ['jumlah' => 0, 'dikerjakan' => 0, 'dinilai' => 0], $b->id === $dipilih, $pemilihLain[$b->id] ?? 0))
            ->values()->all();
    }

    /**
     * Jumlah pengguna lain yang sedang mengerjakan tiap seed.
     *
     * @param  array<int,string>  $idBatch
     * @return array<string,int>
     */
    private function pemilihLain(array $idBatch, User $u): array
    {
        if ($idBatch === []) {
            return [];
        }

        return DB::table('sampling_batch_pilihan')->whereIn('batch_id', $idBatch)->where('user_id', '<>', $u->id)
            ->groupBy('batch_id')->selectRaw('batch_id, COUNT(*) AS n')->pluck('n', 'batch_id')->map(fn ($n) => (int) $n)->all();
    }

    /**
     * Jumlah sampel & item dikerjakan untuk banyak batch sekaligus.
     *
     * @param  array<int,string>  $idBatch
     * @return array<string,array{jumlah:int,dikerjakan:int}>
     */
    private function hitungBanyak(array $idBatch, string $metode): array
    {
        if ($idBatch === []) {
            return [];
        }
        $tabel = $metode === 'kantah' ? 'penugasan_penilaian' : 'titik_lapangan';
        $hasil = [];
        foreach (DB::table($tabel)->whereIn('batch_id', $idBatch)->groupBy('batch_id')
            ->selectRaw("batch_id, COUNT(*) AS jumlah, SUM(CASE WHEN status_antrian <> 'belum' THEN 1 ELSE 0 END) AS dikerjakan, SUM(CASE WHEN status_antrian IN ('selesai','ragu') THEN 1 ELSE 0 END) AS dinilai")->get() as $r) {
            $hasil[(string) $r->batch_id] = ['jumlah' => (int) $r->jumlah, 'dikerjakan' => (int) $r->dikerjakan, 'dinilai' => (int) $r->dinilai];
        }

        return $hasil;
    }

    /** @return array<string,mixed> */
    public function detail(User $u, string $id): array
    {
        $b = $this->ambil($u, $id);
        $dipilih = SamplingBatch::terpilihUntuk($b->metode, $u)?->id === $b->id;

        return $this->ringkas($b, null, $dipilih, $b->jumlahPemilihLain($u->id)) + [
            'konfigurasi' => [
                'target' => $b->target,
                'project_ids' => $b->project_ids,
                'proporsi_kontrol' => $b->proporsi_kontrol,
                'proporsi_ganda' => $b->proporsi_ganda,
                'jumlah_kontrol' => $b->jumlah_kontrol,
                'impor_ragu_kantah' => $b->impor_ragu_kantah,
                'impor_usulan_kantah' => (bool) $b->impor_usulan_kantah,
                'klaster' => $b->klaster,
                'strata' => $b->strata,
            ],
            'contoh_sampel' => $this->contoh($b),
        ];
    }

    /**
     * Data seed berhalaman (menu "Lihat data"): daftar klaim/titik di dalam seed, bukan hanya contoh 10 baris.
     * ATURAN BUTA tetap dijaga seperti pada contoh(): tanpa penanda kontrol/ganda dan tanpa penilai/keputusan; klaim
     * Kantah digabung per (feature, jenis) supaya item ganda tidak tampil dua kali; titik lapangan memakai jenis
     * tampil (jenis samaran untuk kontrol) dan tidak menampilkan `sumber`.
     *
     * @param  array{halaman?:int,per?:int,jenis?:?string,desa?:?string,q?:?string}  $f
     * @return array<string,mixed>
     */
    public function data(User $u, string $id, array $f = []): array
    {
        $b = $this->ambil($u, $id);
        $kantah = $b->metode === 'kantah';
        $tabel = $kantah ? 'penugasan_penilaian' : 'titik_lapangan';
        $kolomJenis = $kantah ? 'jenis' : 'jenis_tampil';
        $per = max(10, min(200, (int) ($f['per'] ?? 25)));
        $halaman = max(1, (int) ($f['halaman'] ?? 1));
        $nama = $this->populasi->namaKantah();

        $dasar = fn () => DB::table($tabel)->where('batch_id', $b->id);
        $q = $dasar();
        if (! empty($f['jenis'])) {
            $q->where($kolomJenis, (string) $f['jenis']);
        }
        if (! empty($f['desa'])) {
            $q->where('desa', (string) $f['desa']);
        }
        if (($cari = trim((string) ($f['q'] ?? ''))) !== '') {
            $q->where('nib', 'like', '%'.addcslashes($cari, '%_\\').'%');
        }

        if ($kantah) {
            $gabung = (clone $q)->selectRaw('feature_id, jenis, MIN(nib) AS nib, MIN(desa) AS desa, MIN(kecamatan) AS kecamatan, MIN(kantah_id) AS kantah_id, MIN(id) AS urut')
                ->groupBy('feature_id', 'jenis');
            $total = DB::query()->fromSub($gabung, 'g')->count();
            $baris = DB::query()->fromSub($gabung, 'g')->orderBy('urut')->forPage($halaman, $per)->get();
        } else {
            $total = (clone $q)->count();
            $baris = $q->orderBy('id')->forPage($halaman, $per)->get(['nib', 'jenis_tampil as jenis', 'desa', 'kecamatan', 'kantah_id']);
        }

        return [
            'seed' => $this->ringkas($b, null, SamplingBatch::terpilihUntuk($b->metode, $u)?->id === $b->id, $b->jumlahPemilihLain($u->id)),
            'halaman' => $halaman,
            'per' => $per,
            'total' => $total,
            'halaman_maks' => max(1, (int) ceil($total / $per)),
            'items' => $baris->map(fn ($r) => [
                'nib' => $r->nib,
                'jenis' => $r->jenis,
                'jenis_label' => JenisPenilaian::label($r->jenis),
                'desa' => $r->desa,
                'kecamatan' => $r->kecamatan,
                'kantah' => $nama[$r->kantah_id] ?? null,
            ])->values()->all(),
            // Pilihan saringan dari seluruh isi seed (bukan hanya halaman ini).
            'opsi' => [
                'desa' => $dasar()->whereNotNull('desa')->where('desa', '<>', '')->distinct()->orderBy('desa')->pluck('desa')->all(),
                'jenis' => $dasar()->distinct()->orderBy($kolomJenis)->pluck($kolomJenis)->map(fn ($j) => ['jenis' => $j, 'jenis_label' => JenisPenilaian::label($j)])->values()->all(),
            ],
        ];
    }

    /**
     * Pilih seed ini untuk pengguna yang memanggil. Hanya pilihan pengguna itu yang berubah: seed lain tidak
     * dinonaktifkan dan pengguna lain (termasuk di Kantah yang sama) tetap mengerjakan seed pilihannya masing-masing.
     * Penilaian yang sudah tersimpan tetap menempel pada seed asalnya.
     *
     * @return array<string,mixed>
     */
    public function muat(User $u, string $id): array
    {
        $b = $this->ambil($u, $id);
        if ($b->status === 'draft') {
            throw new SamplingGagal('Draf belum memiliki sampel. Simpan dulu sebagai seed lewat konfigurasi sampel.', 422);
        }
        SamplingBatch::pilih($u, $b->metode, $b->id);

        return $this->ringkas($b->load('pembuat:id,name,username'), null, true, $b->jumlahPemilihLain($u->id));
    }

    /** @return array<string,mixed> */
    public function duplikasi(User $u, string $id, ?string $nama): array
    {
        return DB::transaction(function () use ($u, $id, $nama) {
            $b = $this->ambil($u, $id);
            $baru = SamplingBatch::create([
                'id' => $this->idBatchBerikutnya($b->metode === 'kantah' ? 'KTH' : 'LAP'),
                'metode' => $b->metode,
                'kantah_id' => $b->kantah_id,
                'pemilik_id' => null,
                'seed' => $b->seed,
                'target' => $b->target,
                'project_ids' => $b->project_ids,
                'proporsi_kontrol' => $b->proporsi_kontrol,
                'jumlah_kontrol' => $b->jumlah_kontrol,
                'proporsi_ganda' => $b->proporsi_ganda,
                'impor_ragu_kantah' => $b->impor_ragu_kantah,
                'impor_usulan_kantah' => $b->impor_usulan_kantah,
                'klaster' => $b->klaster,
                'strata' => $b->strata,
                'status' => 'draft',
                'dibuat_oleh' => $u->id,
                'nama' => Str::limit($nama ?: (($b->nama ?: $b->id).' (salinan)'), 80, ''),
                'asal_id' => $b->id,
            ]);
            SamplingBatchLog::create(['batch_id' => $baru->id, 'user_id' => $u->id, 'aksi' => 'diduplikasi', 'payload' => ['asal' => $b->id]]);

            return $this->ringkas($baru->load('pembuat:id,name,username'), ['jumlah' => 0, 'dikerjakan' => 0, 'dinilai' => 0]);
        });
    }

    /**
     * Hapus seed. Hanya seed yang belum dipakai: tidak ada item selesai/ragu, tidak ada penilaian tersimpan, dan tidak
     * ada temuan tambahan yang lahir dari klaim batch ini; serta tidak sedang dikerjakan pengguna lain (409), supaya
     * antrian rekan tidak hilang tiba-tiba. Seed yang sedang Anda kerjakan sendiri boleh dihapus. Titik/penugasan milik seed ikut dihapus; usulan yang pernah
     * diimpor ke seed ini dilepas lagi (titik_lapangan_id dikosongkan) agar dapat diimpor ulang.
     *
     * @return array{id:string,dihapus:bool}
     */
    public function hapus(User $u, string $id): array
    {
        return DB::transaction(function () use ($u, $id) {
            $b = $this->ambil($u, $id, true);
            if (($lain = $b->jumlahPemilihLain($u->id)) > 0) {
                throw new SamplingGagal("Seed ini sedang dikerjakan {$lain} pengguna lain, sehingga tidak dapat dihapus.", 409);
            }
            // "Dipakai" = ada hasil yang tersimpan (item selesai/ragu, penilaian, atau temuan tambahan). Item yang hanya
            // pernah DIBUKA (status "sedang") belum menyimpan apa pun, jadi tidak menghalangi penghapusan.
            if ($this->dinilai($b) > 0 || $this->adaPenilaian($b) || TemuanTambahan::query()->where('batch_id', $b->id)->exists()) {
                throw new SamplingGagal('Seed ini sudah memiliki hasil penilaian (item selesai/ragu, penilaian, atau temuan tambahan), sehingga tidak dapat dihapus tanpa menghilangkan data penilaian.', 409);
            }

            $idTitik = $b->metode === 'lapangan' ? TitikLapangan::query()->where('batch_id', $b->id)->pluck('id')->all() : [];
            foreach (array_chunk($idTitik, 500) as $potong) {
                TemuanTambahan::query()->whereIn('titik_lapangan_id', $potong)->update(['titik_lapangan_id' => null]);
            }
            if ($b->metode === 'kantah') {
                PenugasanPenilaian::query()->where('batch_id', $b->id)->delete();
            } else {
                TitikLapangan::query()->where('batch_id', $b->id)->delete();
            }
            SamplingBatchLog::query()->where('batch_id', $b->id)->delete();
            SamplingBatch::query()->where('asal_id', $b->id)->update(['asal_id' => null]); // draf turunan kehilangan induknya
            $b->delete();
            Log::info('Seed sampling dihapus', ['batch_id' => $id, 'metode' => $b->metode, 'oleh' => $u->id]);

            return ['id' => $id, 'dihapus' => true];
        });
    }

    // ------------------------------------------------------------------ internal

    private function kueri(User $u)
    {
        // Non-admin: semua seed milik Kantah-nya (terlihat oleh semua validator Kantah itu); admin: semua.
        return SamplingBatch::query()->when(! $u->isAdmin(), fn ($q) => $q->where('kantah_id', (int) ($u->kantah_id ?? -1)));
    }

    private function ambil(User $u, string $id, bool $kunci = false): SamplingBatch
    {
        $q = $this->kueri($u)->whereKey($id);
        $b = ($kunci ? $q->lockForUpdate() : $q)->first();
        if (! $b) {
            throw new SamplingGagal('Seed tidak ditemukan.', 404);
        }

        return $b;
    }

    private function jumlah(SamplingBatch $b): int
    {
        return $b->metode === 'kantah'
            ? PenugasanPenilaian::query()->where('batch_id', $b->id)->count()
            : TitikLapangan::query()->where('batch_id', $b->id)->count();
    }

    /** Ada penilaian tersimpan pada batch ini (penilaian_kantah / penilaian_lapangan). */
    private function adaPenilaian(SamplingBatch $b): bool
    {
        $tabel = $b->metode === 'kantah' ? 'penilaian_kantah' : 'penilaian_lapangan';

        return Schema::hasColumn($tabel, 'batch_id') && DB::table($tabel)->where('batch_id', $b->id)->exists();
    }

    /** Item yang sudah dikerjakan (status antrian bukan "belum"). */
    private function dikerjakan(SamplingBatch $b): int
    {
        $m = $b->metode === 'kantah' ? PenugasanPenilaian::query() : TitikLapangan::query();

        return $m->where('batch_id', $b->id)->where('status_antrian', '!=', 'belum')->count();
    }

    /** Item yang sudah selesai dinilai (status selesai/ragu); item "sedang" hanya terbuka dan belum menyimpan hasil. */
    private function dinilai(SamplingBatch $b): int
    {
        $m = $b->metode === 'kantah' ? PenugasanPenilaian::query() : TitikLapangan::query();

        return $m->where('batch_id', $b->id)->whereIn('status_antrian', ['selesai', 'ragu'])->count();
    }

    /**
     * `status` hanya draft | siap (nilai lama aktif/tersimpan/arsip dibaca sebagai siap). `progres` diturunkan dari
     * isi seed: draft | belum | berjalan | selesai. `dipilih` = seed yang sedang dikerjakan pengguna ini;
     * `dipakai_lain` = jumlah pengguna lain yang sedang mengerjakannya.
     *
     * @return array<string,mixed>
     */
    private function ringkas(SamplingBatch $b, ?array $hitung = null, bool $dipilih = false, int $dipakaiLain = 0): array
    {
        $jumlah = $hitung['jumlah'] ?? $this->jumlah($b);
        $dikerjakan = $hitung['dikerjakan'] ?? $this->dikerjakan($b);
        $dinilai = $hitung['dinilai'] ?? $this->dinilai($b);
        $draf = $b->status === 'draft';

        return [
            'id' => $b->id,
            'metode' => $b->metode,
            'nama' => $b->nama ?: $b->id,
            'seed' => $b->seed,
            'tanggal' => $b->created_at?->toIso8601String(),
            'pembuat' => $b->pembuat?->name ?: $b->pembuat?->username,
            'jumlah_sampel' => $jumlah,
            'sudah_dikerjakan' => $dikerjakan,
            'sudah_dinilai' => $dinilai,
            'status' => $draf ? 'draft' : 'siap',
            'progres' => $draf ? 'draft' : ($jumlah > 0 && $dinilai >= $jumlah ? 'selesai' : ($dikerjakan > 0 ? 'berjalan' : 'belum')),
            'dipilih' => $dipilih,
            'dipakai_lain' => $dipakaiLain,
            'asal_id' => $b->asal_id,
            'kantah_id' => $b->kantah_id,
        ];
    }

    /**
     * Contoh sampel untuk pratinjau (tanpa penanda kontrol/ganda dan tanpa petugas). Kosong untuk draf.
     *
     * @return array<int,array<string,mixed>>
     */
    private function contoh(SamplingBatch $b): array
    {
        $nama = $this->populasi->namaKantah();
        if ($b->metode === 'kantah') {
            $baris = PenugasanPenilaian::query()->where('batch_id', $b->id)->orderBy('id')->limit(self::CONTOH * 3)
                ->get(['feature_id', 'nib', 'jenis', 'desa', 'kecamatan', 'kantah_id'])->unique('feature_id')->take(self::CONTOH);

            return $baris->map(fn ($r) => [
                'nib' => $r->nib, 'jenis' => $r->jenis, 'jenis_label' => JenisPenilaian::label($r->jenis),
                'desa' => $r->desa, 'kantah' => $nama[$r->kantah_id] ?? null,
            ])->values()->all();
        }

        return TitikLapangan::query()->where('batch_id', $b->id)->orderBy('id')->limit(self::CONTOH)
            ->get(['nib', 'jenis_tampil', 'desa', 'kantah_id'])->map(fn ($r) => [
                'nib' => $r->nib, 'jenis' => $r->jenis_tampil, 'jenis_label' => JenisPenilaian::label($r->jenis_tampil),
                'desa' => $r->desa, 'kantah' => $nama[$r->kantah_id] ?? null,
            ])->all();
    }
}
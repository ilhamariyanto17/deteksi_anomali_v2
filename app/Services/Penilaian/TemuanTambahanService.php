<?php

namespace App\Services\Penilaian;

use App\Models\TemuanTambahan;
use App\Models\User;
use App\Support\JenisPenilaian;
use App\Support\Penilaian\PenilaianGagal;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;

/**
 * Temuan tambahan penilai (spesifikasi v0.5, A.5). Temuan dibuat pada bidang tetangga dari klaim yang sedang
 * dinilai; BUKAN sampel acak, sehingga tidak dihitung dalam tingkat konfirmasi, Wilson CI, maupun kappa.
 *
 * Akses: penilai hanya melihat dan membuat temuan miliknya; validator dan admin melihat semua (dalam cakupan Kantah).
 * Pembuatan hanya pada klaim milik sendiri (admin: mana pun). Tidak ada skor model maupun penilaian lain pada keluaran.
 */
class TemuanTambahanService
{
    public function __construct(private PenilaianKantahService $kantah, private BidangService $bidang) {}

    /** @param array{nib:string,lat:float,lon:float,jenis_anomali:string,keputusan:string,keyakinan:int,komentar?:?string,klaim_asal_id:string} $d */
    public function simpan(User $u, array $d): array
    {
        $p = $this->kantah->ambil($u, $d['klaim_asal_id'], true); // hanya pemilik klaim (atau admin)
        $bidang = $this->bidang->cari($u, $d['nib'], null, (int) $p->dataset_id);
        $klaim = DB::table('shp_features')->where('id', $p->feature_id)->value('nib');
        if ($klaim !== null && (string) $klaim === (string) $d['nib']) {
            throw new PenilaianGagal('NIB ini adalah klaim yang sedang dinilai; isi penilaiannya pada form penilaian.', 422);
        }

        $temuan = null;
        for ($coba = 0; $coba < 5 && ! $temuan; $coba++) { // id berurutan; ulangi bila bentrok pada permintaan serentak
            try {
                $temuan = DB::transaction(function () use ($u, $d, $p, $bidang) {
                    $t = TemuanTambahan::create([
                        'id' => $this->idBerikutnya(),
                        'nib' => $d['nib'],
                        'lat' => $d['lat'],
                        'lon' => $d['lon'],
                        'jenis_anomali' => $d['jenis_anomali'],
                        'keputusan' => $d['keputusan'],
                        'keyakinan' => $d['keyakinan'],
                        'komentar' => $d['komentar'] ?? null,
                        'penilai_id' => $u->id,
                        'klaim_asal_id' => $d['klaim_asal_id'],
                        'batch_id' => $p->batch_id,
                        'kantah_id' => $p->kantah_id,
                        'sumber' => 'manual',
                        'sudah_terdeteksi' => $this->bidang->sudahTerdeteksi($bidang, $d['jenis_anomali']),
                        'status_usulan' => 'draft',
                    ]);
                    if (DB::getDriverName() === 'pgsql') {
                        DB::statement('UPDATE temuan_tambahan SET geom = ST_SetSRID(ST_MakePoint(lon, lat), 4326) WHERE id = ?', [$t->id]);
                    }

                    return $t;
                });
            } catch (QueryException $e) {
                if ($coba === 4) {
                    throw $e;
                }
            }
        }

        return $this->baris($temuan->refresh(), $u);
    }

    /**
     * @param  array{klaim_asal_id?:?string,status_usulan?:?string,penilai?:?string}  $f
     * @return array{items:array<int,array<string,mixed>>,total:int}
     */
    public function daftar(User $u, array $f): array
    {
        $q = TemuanTambahan::query()->with('penilai:id,username')->orderByDesc('created_at')->orderByDesc('id');
        if (! $u->isAdmin()) {
            $q->where('kantah_id', (int) ($u->kantah_id ?? -1));
        }
        if (! empty($f['penilai'])) {
            $q->whereHas('penilai', fn ($w) => $w->where('username', $f['penilai']));
        }
        if (! empty($f['klaim_asal_id'])) {
            $q->where('klaim_asal_id', $f['klaim_asal_id']);
        }
        if (! empty($f['status_usulan'])) {
            $q->where('status_usulan', $f['status_usulan']);
        }
        $items = $q->limit(500)->get()->map(fn (TemuanTambahan $t) => $this->baris($t, $u))->all();

        return ['items' => $items, 'total' => count($items)];
    }

    /** draft -> diusulkan. Hanya pembuat temuan (atau admin); jenis harus Shift/Di Luar ADM dan keputusan bukan "bukan anomali". */
    public function usulkan(User $u, string $id): array
    {
        return DB::transaction(function () use ($u, $id) {
            $t = $this->ambil($u, $id, true);
            if (! $u->isAdmin() && (int) $t->penilai_id !== (int) $u->id) {
                throw new PenilaianGagal('Temuan tidak ditemukan.', 404);
            }
            if (! in_array($t->jenis_anomali, JenisPenilaian::JENIS_LAPANGAN, true)) {
                throw new PenilaianGagal('Hanya temuan berjenis Shift atau Di Luar ADM yang dapat diusulkan ke lapangan.', 422);
            }
            if ($t->keputusan === 'bukan') {
                throw new PenilaianGagal('Temuan dengan keputusan "Bukan anomali" tidak dapat diusulkan ke lapangan.', 422);
            }
            if ($t->status_usulan !== 'draft') {
                throw new PenilaianGagal('Hanya temuan berstatus draft yang dapat diusulkan.', 409);
            }
            $t->update(['status_usulan' => 'diusulkan']);

            return $this->baris($t->refresh(), $u);
        });
    }

    /** diusulkan -> disetujui | ditolak. Hanya validator/admin; 409 bila status bukan diusulkan. */
    public function putuskan(User $u, string $id, string $keputusan, ?string $catatan): array
    {
        return DB::transaction(function () use ($u, $id, $keputusan, $catatan) {
            $t = $this->ambil($u, $id, true);
            if ($t->status_usulan !== 'diusulkan') {
                throw new PenilaianGagal('Usulan ini tidak berstatus "diusulkan".', 409);
            }
            $t->update([
                'status_usulan' => $keputusan === 'setujui' ? 'disetujui' : 'ditolak',
                'keputusan_usulan' => ['oleh' => $u->username, 'pada' => now()->toIso8601String(), 'catatan' => $catatan],
            ]);

            return $this->baris($t->refresh(), $u);
        });
    }

    // ------------------------------------------------------------------ internal

    /** Temuan dalam cakupan Kantah pengguna (admin: semua); 404 bila tidak ada. */
    private function ambil(User $u, string $id, bool $kunci = false): TemuanTambahan
    {
        $q = TemuanTambahan::query()->whereKey($id)->when(! $u->isAdmin(), fn ($w) => $w->where('kantah_id', (int) ($u->kantah_id ?? -1)));
        $t = ($kunci ? $q->lockForUpdate() : $q)->first();
        if (! $t) {
            throw new PenilaianGagal('Temuan tidak ditemukan.', 404);
        }

        return $t;
    }


    private function idBerikutnya(): string
    {
        $maks = (int) TemuanTambahan::query()->where('id', 'like', 'TT-%')->get(['id'])->map(fn ($t) => (int) substr($t->id, 3))->max();

        return 'TT-'.str_pad((string) ($maks + 1), 3, '0', STR_PAD_LEFT);
    }

    /** @return array<string,mixed> */
    private function baris(TemuanTambahan $t, User $u): array
    {
        $baris = [
            'id' => $t->id,
            'nib' => $t->nib,
            'lat' => $t->lat,
            'lon' => $t->lon,
            'jenis_anomali' => $t->jenis_anomali,
            'jenis_label' => JenisPenilaian::label($t->jenis_anomali),
            'keputusan' => $t->keputusan,
            'keyakinan' => $t->keyakinan,
            'komentar' => $t->komentar,
            'klaim_asal_id' => $t->klaim_asal_id,
            'sumber' => $t->sumber,
            'sudah_terdeteksi' => $t->sudah_terdeteksi,
            'status_usulan' => $t->status_usulan,
            'catatan_usulan' => $t->keputusan_usulan['catatan'] ?? null,
            'titik_lapangan_id' => $t->titik_lapangan_id,
            'dibuat_pada' => $t->created_at?->toIso8601String(),
        ];
        $baris['penilai'] = $t->penilai?->username; // validator/admin melihat siapa pembuatnya

        return $baris;
    }
}

<?php

namespace App\Services\Penilaian;

use App\Models\User;
use App\Support\JenisPenilaian;
use App\Support\Penilaian\PenilaianGagal;
use Illuminate\Support\Facades\DB;

/**
 * Atribut bidang + jenis anomali yang sudah terdeteksi untuk satu NIB (GET /api/bidang/{nib}), untuk kartu
 * "Bidang tetangga" (spesifikasi v0.5, A.5). Hanya-baca. SENGAJA tanpa skor/confidence model, tingkat
 * keparahan, penanda kontrol/ganda, dan penilaian orang lain.
 *
 * Cakupan: bila `klaim` diberikan, bidang dicari pada dataset klaim itu (tetangga berasal dari dataset yang sama)
 * dan klaim tunduk pada aturan kepemilikan; tanpa `klaim`, non-admin dibatasi ke dataset Kantah-nya.
 */
class BidangService
{
    public function __construct(private PenilaianKantahService $kantah) {}

    /** @return array<string,mixed> */
    public function detail(User $u, string $nib, ?string $klaimKode = null): array
    {
        $f = $this->cari($u, $nib, $klaimKode);

        $anomali = [];
        foreach (JenisPenilaian::PETA as $kode => [$kolom, , $label]) {
            if (! empty($f->$kolom)) {
                $anomali[] = ['jenis' => $kode, 'jenis_label' => $label];
            }
        }

        return [
            'nib' => $f->nib,
            'desa' => $f->kelurahan,
            'kecamatan' => $f->kecamatan,
            'tipe_hak' => $f->tipe_hak,
            'penggunaan' => $f->penggunaan,
            'luas_tertulis_m2' => $f->luas_tertulis === null || $f->luas_tertulis === '' ? null : round((float) $f->luas_tertulis, 2),
            'luas_peta_m2' => $f->luas_peta === null || $f->luas_peta === '' ? null : round((float) $f->luas_peta, 2),
            'asal_data' => $f->sumber_geom,
            'tahun' => $f->tahun,
            'anomali_terdeteksi' => $anomali,
        ];
    }

    /** Apakah jenis tertentu sudah terdeteksi untuk NIB ini (informasi pada temuan tambahan). */
    public function sudahTerdeteksi(object $bidang, string $jenis): bool
    {
        return ! empty($bidang->{JenisPenilaian::kolom($jenis)});
    }

    /** Baris bidang (kolom flag anomali ikut dibaca); 404 bila tidak ada atau di luar cakupan. */
    public function cari(User $u, string $nib, ?string $klaimKode = null, ?int $datasetId = null): object
    {
        if ($klaimKode !== null && $klaimKode !== '') {
            $datasetId = (int) $this->kantah->ambil($u, $klaimKode, false)->dataset_id;
        }
        $kolom = implode(', ', array_map(fn ($c) => 'f.'.$c, ['nib', 'kelurahan', 'kecamatan', 'tipe_hak', 'penggunaan', 'luas_tertulis', 'luas_peta', 'sumber_geom', 'tahun', 'dataset_id', ...JenisPenilaian::semuaKolom()]));
        $q = DB::table('shp_features as f')->leftJoin('shp_datasets as d', 'd.id', '=', 'f.dataset_id')
            ->where('f.nib', $nib)->selectRaw($kolom)->orderByDesc('f.dataset_id');
        if ($datasetId !== null) {
            $q->where('f.dataset_id', $datasetId);
        } elseif (! $u->isAdmin()) {
            $q->where('d.kantah_id', (int) ($u->kantah_id ?? -1));
        }
        $f = $q->first();
        if (! $f) {
            throw new PenilaianGagal('Bidang tidak ditemukan.', 404);
        }

        return $f;
    }
}

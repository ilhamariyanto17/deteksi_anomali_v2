<?php

namespace App\Services\Sampling;

use App\Models\Kantah;
use App\Support\JenisPenilaian;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;

/**
 * Lapisan query populasi untuk sampling. Populasi klaim = baris `shp_features`
 * (hasil deteksi otomatis) yang flag jenis anomalinya true; kantah ditentukan
 * lewat shp_datasets.kantah_id (sama seperti isolasi data yang sudah ada).
 * Kantah null dipetakan ke kunci 0 ("tanpa kantah").
 *
 * Catatan skala: id bidang per strata dimuat ke memori lalu diacak di PHP
 * (supaya hasilnya identik di semua driver dan dapat direproduksi). Aman untuk
 * puluhan–ratusan ribu bidang per jenis.
 */
class PopulasiBidang
{
    private const KOLOM_DUPLIKAT = ['anomali_id_duplikat', 'anomali_nib_duplikat', 'anomali_geometri_duplikat'];

    /** @var int[]|null project (shp_datasets.id) yang boleh masuk populasi; null = semua project. */
    private ?array $datasetIds = null;

    /**
     * Batasi populasi ke project (dataset) tertentu. Berlaku untuk semua query populasi pada instance ini
     * (jumlah per kantah, id bidang, kandidat kontrol, rincian). null = semua project.
     *
     * @param  int[]|null  $ids
     */
    public function batasiDataset(?array $ids): static
    {
        $this->datasetIds = $ids === null ? null : array_values(array_unique(array_map('intval', $ids)));

        return $this;
    }

    private function dasar(): Builder
    {
        $q = DB::table('shp_features as f')->join('shp_datasets as d', 'd.id', '=', 'f.dataset_id');
        if ($this->datasetIds !== null) {
            $q->whereIn('f.dataset_id', $this->datasetIds);
        }

        return $q;
    }

    private function denganKoordinat(Builder $q): Builder
    {
        return $q->whereNotNull('f.center_lat')->whereNotNull('f.center_lng');
    }

    private function kantah(Builder $q, int $kid): Builder
    {
        return $kid === 0 ? $q->whereNull('d.kantah_id') : $q->where('d.kantah_id', $kid);
    }

    /** Bidang tanpa satu pun anomali (7 jenis + 3 jenis duplikat) = calon bidang kontrol. */
    private function tanpaAnomali(Builder $q): Builder
    {
        foreach (JenisPenilaian::semuaKolom() as $kolom) {
            $q->where('f.'.$kolom, false);
        }
        foreach (self::KOLOM_DUPLIKAT as $kolom) {
            $q->where(fn ($w) => $w->where('f.'.$kolom, false)->orWhereNull('f.'.$kolom));
        }

        return $q;
    }

    /** @return array<int,int> kantahKey => jumlah klaim jenis ini */
    public function jumlahPerKantah(string $jenis, bool $wajibKoordinat = false): array
    {
        $q = $this->dasar()->where('f.'.JenisPenilaian::kolom($jenis), true);
        if ($wajibKoordinat) {
            $this->denganKoordinat($q);
        }

        $hasil = [];
        $baris = $q->selectRaw('COALESCE(d.kantah_id, 0) as kid, COUNT(*) as n')
            ->groupBy(DB::raw('COALESCE(d.kantah_id, 0)'))
            ->get();
        foreach ($baris as $b) {
            $hasil[(int) $b->kid] = (int) $b->n;
        }
        ksort($hasil);

        return $hasil;
    }

    /** @return string[] id bidang (urut id) untuk satu jenis di satu kantah */
    public function idPerKantah(string $jenis, int $kid, bool $wajibKoordinat = false): array
    {
        $q = $this->kantah($this->dasar()->where('f.'.JenisPenilaian::kolom($jenis), true), $kid);
        if ($wajibKoordinat) {
            $this->denganKoordinat($q);
        }

        return $this->urutBiner(array_map('strval', $q->pluck('f.id')->all()));
    }

    /**
     * Urutan id diseragamkan di PHP (biner), BUKAN lewat ORDER BY: urutan teks di
     * database bergantung pada collation server, padahal reproduksi sampel dari
     * seed mensyaratkan urutan awal yang identik di server mana pun.
     *
     * @param  string[]  $ids
     * @return string[]
     */
    private function urutBiner(array $ids): array
    {
        sort($ids, SORT_STRING);

        return $ids;
    }

    /**
     * Calon bidang kontrol.
     *
     * @param  int[]|null  $kantahIds  batasi ke kantah tertentu (null = semua)
     * @param  string[]|null  $desa  batasi ke kelurahan tertentu (null = semua)
     * @return array<int,array{id:string,kid:int,desa:?string,su:bool}> su = bidang punya data luas_su
     */
    public function kandidatKontrol(?array $kantahIds = null, bool $wajibKoordinat = false, ?array $desa = null): array
    {
        $q = $this->tanpaAnomali($this->dasar());
        if ($wajibKoordinat) {
            $this->denganKoordinat($q);
        }
        if ($kantahIds !== null) {
            $q->whereIn(DB::raw('COALESCE(d.kantah_id, 0)'), $kantahIds);
        }

        if ($desa !== null) {
            $q->whereIn('f.kelurahan', $desa); // batasi di database agar tidak memuat seluruh bidang tanpa anomali ke memori
        }

        $hasil = $q->selectRaw("f.id as id, COALESCE(d.kantah_id, 0) as kid, f.kelurahan as desa, (f.luas_su IS NOT NULL AND f.luas_su <> '') as su")
            ->get()
            ->map(fn ($r) => ['id' => (string) $r->id, 'kid' => (int) $r->kid, 'desa' => $r->desa, 'su' => (bool) $r->su])
            ->all();
        usort($hasil, fn ($a, $b) => strcmp($a['id'], $b['id']));

        return $hasil;
    }

    /**
     * Rincian bidang untuk disalin ke tabel antrian.
     *
     * @param  string[]  $ids
     * @return array<string,object>  id => {nib,desa,kecamatan,dataset_id,kid,lat,lon}
     */
    public function rincian(array $ids): array
    {
        $hasil = [];
        foreach (array_chunk(array_values(array_unique($ids)), 500) as $potong) {
            $baris = $this->dasar()->whereIn('f.id', $potong)
                ->selectRaw('f.id as id, f.nib as nib, f.kelurahan as desa, f.kecamatan as kecamatan, f.dataset_id as dataset_id, COALESCE(d.kantah_id, 0) as kid, f.center_lat as lat, f.center_lng as lon')
                ->get();
            foreach ($baris as $b) {
                $hasil[(string) $b->id] = $b;
            }
        }

        return $hasil;
    }

    /**
     * Bidang yang sudah dinilai "ragu – perlu lapangan" oleh Kantah, per jenis,
     * dan masih berstatus anomali jenis itu serta punya koordinat.
     *
     * @param  string[]  $jenisList
     * @param  int|null  $kantahId  batasi ke satu Kantah (null = semua)
     * @return array<string,string[]> jenis => id bidang (urut id)
     */
    public function raguLapangan(array $jenisList, ?int $kantahId = null): array
    {
        $hasil = [];
        foreach ($jenisList as $jenis) {
            $ids = DB::table('penilaian_kantah as p')
                ->join('shp_features as f', 'f.id', '=', 'p.feature_id')
                ->join('shp_datasets as d', 'd.id', '=', 'f.dataset_id')
                ->when($kantahId !== null, fn ($q) => $q->where('d.kantah_id', $kantahId))
                ->where('p.keputusan', 'ragu_lapangan')
                ->where('p.jenis', $jenis)
                ->where('f.'.JenisPenilaian::kolom($jenis), true)
                ->whereNotNull('f.center_lat')->whereNotNull('f.center_lng')
                ->distinct()->pluck('p.feature_id')->all();
            $hasil[$jenis] = $this->urutBiner(array_map('strval', $ids));
        }

        return $hasil;
    }

    /**
     * Daftar project (shp_datasets) yang punya bidang anomali beserta jumlah klaim per jenis anomali.
     * Dipakai UI untuk memilih project mana yang ikut disampel (tidak terpengaruh batasiDataset()).
     *
     * @param  int|null  $batasKantah  batasi ke satu Kantah (null = semua)
     * @return array<int,array{id:int,kode:?string,nama:?string,wilayah:?string,kelurahan:?string,kantah_id:int,kantah:string,per_jenis:array<string,int>,total:int}>
     */
    public function ringkasanProject(?int $batasKantah = null): array
    {
        $pilih = ['d.id', 'd.kode', 'd.nama', 'd.wilayah', 'd.kelurahan', 'd.kantah_id'];
        $alias = [];
        foreach (JenisPenilaian::semua() as $i => $jenis) {
            $alias[$jenis] = 'j'.$i;
            $pilih[] = DB::raw('SUM(CASE WHEN f.'.JenisPenilaian::kolom($jenis).' THEN 1 ELSE 0 END) as j'.$i);
        }

        $q = DB::table('shp_features as f')->join('shp_datasets as d', 'd.id', '=', 'f.dataset_id');
        if ($batasKantah !== null) {
            $this->kantah($q, $batasKantah);
        }
        $baris = $q->select($pilih)->groupBy('d.id', 'd.kode', 'd.nama', 'd.wilayah', 'd.kelurahan', 'd.kantah_id')->get();

        $namaKantah = $this->namaKantah();
        $hasil = [];
        foreach ($baris as $b) {
            $perJenis = [];
            foreach ($alias as $jenis => $a) {
                $perJenis[$jenis] = (int) $b->{$a};
            }
            $total = array_sum($perJenis);
            if ($total === 0) {
                continue; // project tanpa bidang anomali tidak relevan untuk sampel
            }
            $kid = (int) ($b->kantah_id ?? 0);
            $hasil[] = [
                'id' => (int) $b->id,
                'kode' => $b->kode,
                'nama' => $b->nama,
                'wilayah' => $b->wilayah,
                'kelurahan' => $b->kelurahan,
                'kantah_id' => $kid,
                'kantah' => $namaKantah[$kid] ?? "Kantah {$kid}",
                'per_jenis' => $perJenis,
                'total' => $total,
            ];
        }
        usort($hasil, fn ($a, $b) => [$a['kantah'], (string) $a['nama'], $a['id']] <=> [$b['kantah'], (string) $b['nama'], $b['id']]);

        return $hasil;
    }

    /** @return array<int,string> id kantah => nama (kunci 0 = tanpa kantah) */
    public function namaKantah(): array
    {
        return [0 => 'Tanpa Kantah'] + Kantah::query()->pluck('nama', 'id')->all();
    }
}

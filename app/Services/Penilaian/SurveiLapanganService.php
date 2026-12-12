<?php

namespace App\Services\Penilaian;

use App\Models\PenilaianLapangan;
use App\Models\SamplingBatch;
use App\Models\TitikLapangan;
use App\Models\User;
use App\Support\JenisPenilaian;
use App\Support\Penilaian\PenilaianGagal;
use App\Support\Penilaian\Statistik;
use App\Support\Penilaian\Tm3;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * Logika Survei Lapangan (spesifikasi Bagian B, modifikasi: Shift + Di Luar ADM + kontrol tersamar).
 *
 * ATURAN BUTA — dijaga di satu tempat ini, bukan di controller:
 *  - kolom `sumber` (acak | kontrol | impor_kantah | impor_usulan) TIDAK PERNAH keluar ke antrian, progres, maupun detail;
 *    bidang kontrol tampil sebagai klaim biasa dengan `jenis_tampil` samaran;
 *  - penilai hanya melihat/mengubah titik miliknya sendiri; titik orang lain dijawab 404 (bukan 403)
 *    supaya keberadaannya tidak bocor;
 *  - urutan antrian = kolom `urutan` (hasil sampling), sama untuk semua pengguna;
 *  - hanya validator/admin yang mendapat rekap (memuat kontrol dan cek silang Kantah);
 *  - satu titik = satu konfirmasi, tidak dapat ditimpa.
 */
class SurveiLapanganService
{
    /** Solusi GNSS. */
    public const AKURASI = ['fix', 'float', 'single'];

    public const BATAS_FISIK = ['Patok ditemukan', 'Pagar/tembok', 'Pematang/batas alam', 'Tidak ada batas fisik'];

    public const LETAK_ADM = ['di_dalam', 'desa_lain', 'melintasi'];

    /** Batas jumlah titik batas GNSS per konfirmasi. */
    public const MAKS_TITIK = 50;

    /** Minimal titik batas untuk menghitung pergeseran (Shift). */
    /** Titik acuan pada bidang di peta (v0.5): pusat bidang atau salah satu dari empat sudut S1–S4. */
    public const ACUAN = ['centroid', 'S1', 'S2', 'S3', 'S4'];

    public const MIN_TITIK_SHIFT = 1; // v0.5: sebelumnya 3; titik tambahan opsional

    private const TOLERANSI_DURASI_DETIK = 2;

    /** Seed yang sedang dikerjakan pengguna ini (pilihannya sendiri); null bila belum memilih. */
    public function batchTerpilih(?User $u = null): ?SamplingBatch
    {
        return SamplingBatch::terpilihUntuk('lapangan', $u);
    }

    /** Ringkasan seed untuk header antrian, supaya pengguna tahu seed mana yang sedang dibuka. */
    private function ringkasBatch(?SamplingBatch $b): ?array
    {
        return $b ? ['id' => $b->id, 'nama' => $b->nama ?: $b->id, 'seed' => $b->seed] : null;
    }

    /** Non-admin hanya melihat data Kantah-nya sendiri (isolasi per Kantah); admin = null (semua Kantah). */
    private function batasKantah(?User $u): ?int
    {
        return ($u === null || $u->isAdmin()) ? null : (int) ($u->kantah_id ?? -1);
    }

    // ------------------------------------------------------------------ antrian

    private function kueriAntrian(User $u, SamplingBatch $batch): Builder
    {
        return DB::table('titik_lapangan as t')
            ->leftJoin('kantah as k', 'k.id', '=', 't.kantah_id')
            ->leftJoin('users as sv', 'sv.id', '=', 't.surveyor_id')
            ->where('t.batch_id', $batch->id)
            ->when($this->batasKantah($u) !== null, fn ($q) => $q->where('t.kantah_id', $this->batasKantah($u)));
    }

    private function terapkanFilter(Builder $q, User $u, array $f): void
    {
        if (! empty($f['jenis']) && in_array($f['jenis'], JenisPenilaian::JENIS_LAPANGAN, true)) {
            $q->where('t.jenis_tampil', $f['jenis']);
        }
        if (! empty($f['status']) && in_array($f['status'], JenisPenilaian::STATUS_ANTRIAN, true)) {
            $q->where('t.status_antrian', $f['status']);
        }
        if (! empty($f['surveyor'])) {
            $q->where('sv.username', $f['surveyor']);
        }
    }

    /**
     * Antrian + data titik (dipakai juga oleh peta sebaran dan unduh KML). Tanpa `sumber`.
     *
     * @param  array{jenis?:?string,status?:?string,surveyor?:?string}  $f
     * @return array{items:array<int,array<string,mixed>>,total:int}
     */
    public function antrian(User $u, array $f = []): array
    {
        $batch = $this->batchTerpilih($u);
        if (! $batch) {
            return ['items' => [], 'total' => 0, 'batch' => null];
        }

        $q = $this->kueriAntrian($u, $batch)
            ->leftJoin('penilaian_lapangan as pl', 'pl.titik_id', '=', 't.id');
        $this->terapkanFilter($q, $u, $f);

        $baris = $q->orderBy('t.urutan')->orderBy('t.surveyor_id')->orderBy('t.id')
            ->get(['t.id', 't.nib', 't.jenis_tampil', 't.desa', 't.lat', 't.lon', 't.status_antrian', 't.surveyor_id',
                'k.nama as kantah', 'sv.username as surveyor', 'pl.durasi_detik', 't.mulai_pada', 'pl.disimpan_pada']);

        $items = $baris->map(fn ($r) => [
            'id' => $r->id,
            'nib' => $r->nib,
            'jenis' => $r->jenis_tampil,
            'jenis_label' => JenisPenilaian::label($r->jenis_tampil),
            'kantah' => $r->kantah,
            'desa' => $r->desa,
            'lat' => (float) $r->lat,
            'lon' => (float) $r->lon,
            'surveyor' => $r->surveyor,
            'milik_sendiri' => (int) $r->surveyor_id === (int) $u->id,
            'status_antrian' => $r->status_antrian,
            'durasi_detik' => $r->durasi_detik === null ? null : (int) $r->durasi_detik,
            'mulai_pada' => $r->mulai_pada ? Carbon::parse($r->mulai_pada)->toIso8601String() : null,
            'selesai_pada' => $r->disimpan_pada ? Carbon::parse($r->disimpan_pada)->toIso8601String() : null,
        ])->all();

        return ['items' => $items, 'total' => count($items), 'batch' => $this->ringkasBatch($batch)];
    }

    /**
     * Progres: HANYA jumlah (total/selesai). "Selesai" mencakup status selesai dan ragu.
     *
     * @return array{per_jenis:array<int,array<string,mixed>>,per_surveyor:array<int,array<string,mixed>>}
     */
    public function progres(User $u): array
    {
        $batch = $this->batchTerpilih($u);
        if (! $batch) {
            return ['per_jenis' => [], 'per_surveyor' => []];
        }

        $perJenis = [];
        $perSurveyor = [];
        foreach ($this->kueriAntrian($u, $batch)->get(['t.jenis_tampil', 't.status_antrian', 'sv.username as surveyor']) as $r) {
            $selesai = in_array($r->status_antrian, ['selesai', 'ragu'], true) ? 1 : 0;
            $perJenis[$r->jenis_tampil] ??= ['total' => 0, 'selesai' => 0];
            $perJenis[$r->jenis_tampil]['total']++;
            $perJenis[$r->jenis_tampil]['selesai'] += $selesai;
            $nama = $r->surveyor ?? '(belum ditugaskan)';
            $perSurveyor[$nama] ??= ['total' => 0, 'selesai' => 0];
            $perSurveyor[$nama]['total']++;
            $perSurveyor[$nama]['selesai'] += $selesai;
        }

        $hasilJenis = [];
        foreach (JenisPenilaian::JENIS_LAPANGAN as $kode) {
            if (isset($perJenis[$kode])) {
                $hasilJenis[] = ['jenis' => $kode, 'jenis_label' => JenisPenilaian::label($kode)] + $perJenis[$kode];
            }
        }
        ksort($perSurveyor);
        $hasilSurveyor = [];
        foreach ($perSurveyor as $nama => $v) {
            $hasilSurveyor[] = ['surveyor' => $nama] + $v;
        }

        return ['per_jenis' => $hasilJenis, 'per_surveyor' => $hasilSurveyor];
    }

    // ------------------------------------------------------------ akses per titik

    /**
     * @param  bool  $hanyaPemilik  true = wajib milik $u atau admin (untuk mengubah data); false = pemilik,
     *                              atau validator/admin (untuk melihat).
     */
    private function ambil(User $u, string $id, bool $hanyaPemilik, bool $kunci = false): TitikLapangan
    {
        $q = TitikLapangan::query()->where('id', $id);
        if ($kunci) {
            $q->lockForUpdate();
        }
        $t = $q->first();
        if ($t && ($kid = $this->batasKantah($u)) !== null && (int) $t->kantah_id !== $kid) {
            $t = null; // titik Kantah lain: dijawab 404
        }

        $pemilik = $t && $t->surveyor_id !== null && (int) $t->surveyor_id === (int) $u->id;
        $boleh = $t && ($pemilik || $u->isAdmin() || ! $hanyaPemilik); // validator: boleh melihat, mengubah hanya titik miliknya
        if (! $boleh) {
            throw new PenilaianGagal('Titik tidak ditemukan.', 404);
        }

        return $t;
    }

    /** Titik hanya dapat dikerjakan bila batch-nya sudah berisi sampel (bukan draf). Seed lain yang tidak sedang dipilih tetap boleh. */
    private function pastikanBatchSiap(TitikLapangan $t): void
    {
        if (! SamplingBatch::query()->siap()->whereKey($t->batch_id)->exists()) {
            throw new PenilaianGagal('Seed survei lapangan ini belum siap atau sudah dihapus.', 409);
        }
    }

    /** Pusat bidang di peta (TM-3, meter) dari lat/lon titik. */
    private function pusatPeta(TitikLapangan $t): array
    {
        $p = Tm3::maju((float) $t->lon, (float) $t->lat);

        return ['x' => round($p['x'], 2), 'y' => round($p['y'], 2), 'zona' => 'TM-3 zona '.$p['zona']];
    }

    /** @return array<string,mixed> */
    public function detail(User $u, string $id): array
    {
        $t = $this->ambil($u, $id, false);
        $t->loadMissing(['kantah', 'surveyor', 'penilaian']);
        $pusat = $this->pusatPeta($t);

        return [
            'id' => $t->id,
            'nib' => $t->nib,
            'jenis' => $t->jenis_tampil,
            'jenis_label' => JenisPenilaian::label($t->jenis_tampil),
            'desa' => $t->desa,
            'kecamatan' => $t->kecamatan,
            'kantah' => $t->kantah?->nama,
            'surveyor' => $t->surveyor?->username,
            'milik_sendiri' => $t->surveyor_id !== null && (int) $t->surveyor_id === (int) $u->id,
            'lat' => (float) $t->lat,
            'lon' => (float) $t->lon,
            'geometry' => $this->geometri($t->feature_id),
            'pusat_peta' => ['x' => $pusat['x'], 'y' => $pusat['y']],
            'titik_acuan' => ['centroid' => ['x' => $pusat['x'], 'y' => $pusat['y']]] + $this->sudutBidang($this->geometri($t->feature_id)),
            'zona' => $pusat['zona'],
            'maks_jarak_pusat_m' => (float) config('penilaian.tm3.maks_jarak_pusat_m'),
            'status_antrian' => $t->status_antrian,
            'mulai_pada' => $t->mulai_pada?->toIso8601String(),
            'hasil' => $t->penilaian ? $this->hasil($t->penilaian) : null,
        ];
    }

    /** GeoJSON bidang di peta (PostGIS); null bila bukan PostgreSQL atau bidang sumber sudah tidak ada. */
    private function geometri(?string $featureId): ?array
    {
        if ($featureId === null || DB::getDriverName() !== 'pgsql') {
            return null;
        }
        $r = DB::selectOne('SELECT ST_AsGeoJSON(geom) AS g FROM shp_features WHERE id = ?', [$featureId]);

        return $r && $r->g ? json_decode($r->g, true) : null;
    }

    /** @return array<string,mixed> */
    private function hasil(PenilaianLapangan $n): array
    {
        return [
            'status' => $n->status,
            'titik_batas' => $n->titik_batas ?? [],
            'akurasi' => $n->akurasi,
            'pdop' => $n->pdop,
            'batas_fisik' => $n->batas_fisik,
            'pergeseran' => $n->dx_m === null || $n->dy_m === null ? null : [
                'dx' => $n->dx_m,
                'dy' => $n->dy_m,
                'besar' => round(hypot($n->dx_m, $n->dy_m), 2),
            ],
            'letak_adm' => $n->letak_adm,
            'desa_lapangan' => $n->desa_lapangan,
            'dikonfirmasi_aparat' => $n->dikonfirmasi_aparat,
            'catatan' => $n->catatan,
            'durasi_detik' => $n->durasi_detik,
            'disimpan_pada' => $n->disimpan_pada?->toIso8601String(),
        ];
    }

    // ------------------------------------------------------------- mulai / batal

    /** Buka titik: Belum -> Sedang dinilai (mulai_pada diset server). Idempotent. */
    public function mulai(User $u, string $id): array
    {
        return DB::transaction(function () use ($u, $id) {
            $t = $this->ambil($u, $id, true, true);
            $this->pastikanBatchSiap($t);
            if ($t->status_antrian === 'belum') {
                $t->update(['status_antrian' => 'sedang', 'mulai_pada' => now()]);
            }

            return ['ok' => true, 'status' => $t->status_antrian];
        });
    }

    /** "‹ Antrian" tanpa menyimpan: Sedang -> Belum. Tidak berpengaruh pada titik yang sudah dikonfirmasi. */
    public function batal(User $u, string $id): array
    {
        return DB::transaction(function () use ($u, $id) {
            $t = $this->ambil($u, $id, true, true);
            $this->pastikanBatchSiap($t);
            if ($t->status_antrian === 'sedang') {
                $t->update(['status_antrian' => 'belum', 'mulai_pada' => null]);
            }

            return ['ok' => true, 'status' => $t->status_antrian];
        });
    }

    // ------------------------------------------------------------------- simpan

    /**
     * Simpan konfirmasi lapangan. `nib` dan `pergeseran` dari klien diabaikan: server memakai data titik
     * dan menghitung pergeseran sendiri (rata-rata titik GNSS − titik acuan pada bidang di peta, TM-3).
     *
     * Durasi: nilai klien dibatasi waktu server sejak titik dibuka (mulai_pada); < 5 detik ditandai
     * untuk ditinjau validator.
     *
     * @return array{ok:bool,penilaian_id:int,status_antrian:string,pergeseran:?array}
     */
    public function simpan(User $u, string $id, array $d): array
    {
        return DB::transaction(function () use ($u, $id, $d) {
            $t = $this->ambil($u, $id, true, true);
            $this->pastikanBatchSiap($t);
            if (PenilaianLapangan::query()->where('titik_id', $t->id)->exists()) {
                throw new PenilaianGagal('Titik ini sudah dikonfirmasi dan tidak dapat diubah.', 409);
            }
            if (isset($d['jenis']) && $d['jenis'] !== $t->jenis_tampil) {
                throw new PenilaianGagal('Jenis pada permintaan tidak sama dengan jenis titik ini.', 422);
            }

            $jenis = $t->jenis_tampil;
            $status = $d['status'];
            $akurasi = $d['akurasi'] ?? null;
            $titikBatas = array_map(fn ($p) => [
                'nama' => isset($p['nama']) && $p['nama'] !== '' ? (string) $p['nama'] : null,
                'x' => (float) $p['x'],
                'y' => (float) $p['y'],
                'solusi' => $p['solusi'] ?? $akurasi,
                'acuan' => in_array($p['acuan'] ?? null, self::ACUAN, true) ? $p['acuan'] : 'centroid',
            ], array_values($d['titik_batas'] ?? []));

            if ($jenis === 'shift' && $status === 'terkonfirmasi' && count($titikBatas) < self::MIN_TITIK_SHIFT) {
                throw new PenilaianGagal('Shift terkonfirmasi wajib memuat minimal '.self::MIN_TITIK_SHIFT.' titik batas GNSS.', 422);
            }
            if ($jenis === 'luar_adm' && $status !== 'tidak_pasti' && empty($d['letak_adm'])) {
                throw new PenilaianGagal('Di Luar ADM: isi letak bidang terhadap batas administrasi.', 422);
            }

            $pergeseran = $jenis === 'shift' && count($titikBatas) >= self::MIN_TITIK_SHIFT
                ? $this->hitungPergeseran($t, $titikBatas)
                : null;

            $sekarang = now();
            $durasi = isset($d['durasi_detik']) ? (int) $d['durasi_detik'] : null;
            $mulai = $t->mulai_pada;
            if ($mulai) {
                $server = max(0, $sekarang->getTimestamp() - $mulai->getTimestamp());
                if ($durasi === null || $durasi > $server + self::TOLERANSI_DURASI_DETIK) {
                    $durasi = $server;
                }
            } elseif ($durasi === null) {
                throw new PenilaianGagal('durasi_detik wajib diisi bila titik belum dibuka lewat /mulai.', 422);
            } elseif (! empty($d['dimulai_pada'])) {
                $mulai = Carbon::parse($d['dimulai_pada']);
            }

            $adm = $jenis === 'luar_adm';
            $n = PenilaianLapangan::create([
                'titik_id' => $t->id,
                'batch_id' => $t->batch_id,
                'surveyor_id' => $u->id,
                'jenis' => $jenis,
                'feature_id' => $t->is_kontrol ? null : $t->feature_id,
                'status' => $status,
                'titik_batas' => $titikBatas ?: null,
                'akurasi' => $akurasi,
                'pdop' => $d['pdop'] ?? null,
                'batas_fisik' => $jenis === 'shift' ? ($d['batas_fisik'] ?? null) : null,
                'dx_m' => $pergeseran['dx'] ?? null,
                'dy_m' => $pergeseran['dy'] ?? null,
                'letak_adm' => $adm ? ($d['letak_adm'] ?? null) : null,
                'desa_lapangan' => $adm ? ($d['desa_lapangan'] ?? null) : null,
                'dikonfirmasi_aparat' => $adm ? ($d['dikonfirmasi_aparat'] ?? null) : null,
                'penyebab' => $d['penyebab'] ?? null,
                'foto' => ! empty($d['foto']) ? array_values($d['foto']) : null,
                'catatan' => $d['catatan'] ?? null,
                'durasi_detik' => $durasi,
                'dimulai_pada' => $mulai,
                'disimpan_pada' => $sekarang,
            ]);

            $statusAntrian = JenisPenilaian::statusAntrianDariLapangan($status);
            $t->update(['status_antrian' => $statusAntrian]);

            return [
                'ok' => true,
                'penilaian_id' => $n->id,
                'status_antrian' => $statusAntrian,
                'pergeseran' => $pergeseran,
            ];
        });
    }

    /**
     * Vektor pergeseran = rata-rata (titik GNSS − titik acuan pada bidang di peta: centroid atau sudut S1–S4)
     * (TM-3, meter; dx = Timur, dy = Utara).
     * Ditolak bila terlalu jauh: hampir pasti salah zona / false northing / urutan X-Y, bukan pergeseran sungguhan.
     *
     * @param  array<int,array{x:float,y:float,acuan?:string}>  $titik
     * @return array{dx:float,dy:float,besar:float}
     */
    private function hitungPergeseran(TitikLapangan $t, array $titik): array
    {
        $pusat = $this->pusatPeta($t);
        $acuan = ['centroid' => ['x' => $pusat['x'], 'y' => $pusat['y']]];
        if (array_filter($titik, fn ($p) => ($p['acuan'] ?? 'centroid') !== 'centroid') !== []) {
            $acuan += $this->sudutBidang($this->geometri($t->feature_id)); // S1–S4 hanya dimuat bila dipakai
        }

        // dx, dy = rata-rata (titik GNSS − titik acuan yang dipilih untuk titik itu), TM-3, meter.
        $n = count($titik);
        $sx = $sy = 0.0;
        foreach ($titik as $p) {
            $k = $p['acuan'] ?? 'centroid';
            if (! isset($acuan[$k])) {
                throw new PenilaianGagal("Titik acuan {$k} tidak tersedia untuk bidang ini.", 422);
            }
            $sx += $p['x'] - $acuan[$k]['x'];
            $sy += $p['y'] - $acuan[$k]['y'];
        }
        $dx = $sx / $n;
        $dy = $sy / $n;
        $besar = hypot($dx, $dy);
        $maks = (float) config('penilaian.tm3.maks_jarak_pusat_m');
        if ($besar > $maks) {
            throw new PenilaianGagal(sprintf(
                'Koordinat titik batas berjarak %d m dari pusat bidang di peta (batas %d m). Periksa sistem koordinat: %s, urutan X (Timur) lalu Y (Utara).',
                round($besar), round($maks), $pusat['zona']
            ), 422);
        }

        return ['dx' => round($dx, 2), 'dy' => round($dy, 2), 'besar' => round($besar, 2)];
    }

    /**
     * Sudut bidang di peta S1–S4 (TM-3, meter): empat titik pertama cincin luar poligon, sesuai urutan data,
     * tanpa titik penutup. Bidang bersudut kurang dari empat hanya memiliki sebagian S. Kosong bila geometri tidak tersedia.
     *
     * @return array<string,array{x:float,y:float}>
     */
    private function sudutBidang(?array $geom): array
    {
        $cincin = match ($geom['type'] ?? null) {
            'Polygon' => $geom['coordinates'][0] ?? null,
            'MultiPolygon' => $geom['coordinates'][0][0] ?? null,
            default => null,
        };
        if (! is_array($cincin) || $cincin === []) {
            return [];
        }
        if (count($cincin) > 1 && $cincin[0] === $cincin[count($cincin) - 1]) {
            array_pop($cincin);
        }
        $hasil = [];
        foreach (array_slice($cincin, 0, 4) as $i => $c) {
            $p = Tm3::maju((float) $c[0], (float) $c[1]);
            $hasil['S'.($i + 1)] = ['x' => round($p['x'], 2), 'y' => round($p['y'], 2)];
        }

        return $hasil;
    }

    // -------------------------------------------------------------------- rekap

    /**
     * Rekap untuk validator/admin. Bidang kontrol dikeluarkan dari statistik klaim dan dilaporkan
     * terpisah; "selesai" mencakup kontrol, sedangkan `per_jenis` hanya klaim.
     *
     * @return array<string,mixed>
     */
    public function rekap(?string $batchId = null, ?User $u = null): array
    {
        $lapangan = fn () => SamplingBatch::query()->where('metode', 'lapangan');
        $batch = $batchId
            ? $lapangan()->find($batchId)
            : ($this->batchTerpilih($u) ?? $lapangan()->orderByDesc('created_at')->orderByDesc('id')->first());
        if (! $batch) {
            return $this->rekapKosong();
        }

        $baris = DB::table('titik_lapangan as t')
            ->leftJoin('penilaian_lapangan as pl', 'pl.titik_id', '=', 't.id')
            ->leftJoin('users as u', 'u.id', '=', 'pl.surveyor_id')
            ->where('t.batch_id', $batch->id)
            ->when($this->batasKantah($u) !== null, fn ($q) => $q->where('t.kantah_id', $this->batasKantah($u)))
            ->orderBy('t.urutan')->orderBy('t.id')
            ->get(['t.id', 't.nib', 't.sumber', 't.jenis_tampil', 't.feature_id',
                'pl.status', 'pl.dx_m', 'pl.dy_m', 'pl.letak_adm', 'pl.durasi_detik', 'u.username']);

        $perJenis = [];
        foreach (JenisPenilaian::JENIS_LAPANGAN as $j) {
            $perJenis[$j] = ['jenis' => $j, 'jenis_label' => JenisPenilaian::label($j), 'sampel' => 0,
                'selesai' => 0, 'terkonfirmasi' => 0, 'bukan' => 0, 'tidak_pasti' => 0];
        }
        $kontrol = ['n' => 0, 'bukan' => 0, 'anomali' => 0, 'tidak_pasti' => 0];
        // Titik dari usulan Kantah yang disetujui: bukan sampel acak, dilaporkan terpisah dan tidak masuk Wilson CI/CE95/kappa.
        $usulan = ['n' => 0, 'selesai' => 0, 'terkonfirmasi' => 0, 'bukan' => 0, 'tidak_pasti' => 0];
        $dx = $dy = [];
        $adm = ['di_dalam' => 0, 'desa_lain' => 0, 'melintasi' => 0, 'tidak_pasti' => 0];
        $perSurveyor = [];
        $cepat = [];
        $selesai = 0;

        foreach ($baris as $r) {
            $isKontrol = $r->sumber === 'kontrol';
            $isUsulan = $r->sumber === 'impor_usulan';
            if ($isUsulan) {
                $usulan['n']++;
            } elseif (! $isKontrol && isset($perJenis[$r->jenis_tampil])) {
                $perJenis[$r->jenis_tampil]['sampel']++;
            }
            if ($r->status === null) {
                continue;
            }
            $selesai++;

            if ($isUsulan) {
                $usulan['selesai']++;
                $usulan[$r->status]++;
            } elseif ($isKontrol) {
                $kontrol['n']++;
                $kontrol[match ($r->status) { 'terkonfirmasi' => 'anomali', 'bukan' => 'bukan', default => 'tidak_pasti' }]++;
            } elseif (isset($perJenis[$r->jenis_tampil])) {
                $perJenis[$r->jenis_tampil]['selesai']++;
                $perJenis[$r->jenis_tampil][$r->status]++;
                if ($r->jenis_tampil === 'shift' && $r->status === 'terkonfirmasi' && $r->dx_m !== null && $r->dy_m !== null) {
                    $dx[] = (float) $r->dx_m;
                    $dy[] = (float) $r->dy_m;
                }
                if ($r->jenis_tampil === 'luar_adm') {
                    if ($r->status === 'tidak_pasti') {
                        $adm['tidak_pasti']++;
                    } elseif (isset($adm[$r->letak_adm])) {
                        $adm[$r->letak_adm]++;
                    }
                }
            }

            $nama = $r->username ?? '(dihapus)';
            $perSurveyor[$nama] ??= ['surveyor' => $nama, 'selesai' => 0, 'terkonfirmasi' => 0, 'bukan' => 0,
                'tidak_pasti' => 0, 'ditandai_cepat' => 0, '_durasi' => 0, '_n' => 0];
            $s = &$perSurveyor[$nama];
            $s['selesai']++;
            $s[$r->status]++;
            if ($r->durasi_detik !== null) {
                $s['_durasi'] += (int) $r->durasi_detik;
                $s['_n']++;
            }
            if (JenisPenilaian::terlaluCepat($r->durasi_detik === null ? null : (int) $r->durasi_detik)) {
                $s['ditandai_cepat']++;
                if (count($cepat) < 200) {
                    $cepat[] = ['id' => $r->id, 'nib' => $r->nib, 'jenis' => $r->jenis_tampil,
                        'jenis_label' => JenisPenilaian::label($r->jenis_tampil), 'surveyor' => $nama,
                        'durasi_detik' => (int) $r->durasi_detik];
                }
            }
            unset($s);
        }

        $jenisHasil = [];
        foreach ($perJenis as $j) {
            if ($j['sampel'] === 0) {
                continue;
            }
            $j['tingkat_konfirmasi'] = Statistik::wilson($j['terkonfirmasi'], $j['terkonfirmasi'] + $j['bukan']);
            $jenisHasil[] = $j;
        }

        ksort($perSurveyor);
        $perSurveyor = array_values(array_map(function ($s) {
            $s['rata_durasi_detik'] = $s['_n'] ? (int) round($s['_durasi'] / $s['_n']) : null;
            unset($s['_durasi'], $s['_n']);

            return $s;
        }, $perSurveyor));

        $kontrol['fn_kontrol'] = Statistik::wilson($kontrol['anomali'], $kontrol['anomali'] + $kontrol['bukan']);
        $posisi = Statistik::akurasiPosisi($dx, $dy);

        return [
            'batch_id' => $batch->id,
            'seed' => $batch->seed,
            'total_titik' => count($baris),
            'selesai' => $selesai,
            'per_jenis' => $jenisHasil,
            'kontrol' => $kontrol,
            'usulan_kantah' => $usulan,
            'pergeseran' => [
                'dx' => $dx,
                'dy' => $dy,
                'rmse_x' => $posisi['rmse_x'] ?? null,
                'rmse_y' => $posisi['rmse_y'] ?? null,
                'rmse_r' => $posisi['rmse_r'] ?? null,
                'ce95' => $posisi['ce95'] ?? null,
                'median_besar' => $posisi['median_besar'] ?? null,
                'arah' => Statistik::sebaranArah($dx, $dy),
            ],
            'letak_adm' => $adm,
            'per_surveyor' => $perSurveyor,
            'ditandai_cepat' => $cepat,
            'cek_silang_kantah' => $this->cekSilangKantah($baris),
        ];
    }

    /**
     * Opsional: titik klaim (bukan kontrol) yang juga dinilai Ahli Kantah dengan keputusan tegas.
     * Matriks = [Kantah terkonf & Lap terkonf, Kantah terkonf & Lap bukan, Kantah bukan & Lap terkonf, Kantah bukan & Lap bukan].
     * Bila dinilai ganda di Kantah, keputusan resmi = yang lebih dulu disimpan.
     *
     * @return array{opsional:bool,matriks:int[],kappa:?float}|null
     */
    private function cekSilangKantah($baris): ?array
    {
        $lap = [];
        foreach ($baris as $r) {
            if (! in_array($r->sumber, ['kontrol', 'impor_usulan'], true) && $r->feature_id !== null && in_array($r->status, ['terkonfirmasi', 'bukan'], true)) {
                $lap[$r->feature_id.'|'.$r->jenis_tampil] = $r->status;
            }
        }
        if ($lap === []) {
            return null;
        }

        $kantah = [];
        foreach (array_chunk(array_unique(array_map(fn ($k) => explode('|', $k)[0], array_keys($lap))), 500) as $potong) {
            $rows = DB::table('penilaian_kantah')
                ->whereIn('feature_id', $potong)
                ->whereIn('keputusan', ['terkonfirmasi', 'bukan'])
                ->orderBy('disimpan_pada')->orderBy('id')
                ->get(['feature_id', 'jenis', 'keputusan']);
            foreach ($rows as $k) {
                $kantah[$k->feature_id.'|'.$k->jenis] ??= $k->keputusan;
            }
        }

        $m = [0, 0, 0, 0];
        $pasangan = [];
        foreach ($lap as $kunci => $statusLap) {
            if (! isset($kantah[$kunci])) {
                continue;
            }
            $m[($kantah[$kunci] === 'terkonfirmasi' ? 0 : 2) + ($statusLap === 'terkonfirmasi' ? 0 : 1)]++;
            $pasangan[] = [$kantah[$kunci], $statusLap];
        }
        if ($pasangan === []) {
            return null;
        }

        return ['opsional' => true, 'matriks' => $m, 'kappa' => Statistik::kappa($pasangan)];
    }

    private function rekapKosong(): array
    {
        return [
            'batch_id' => null,
            'total_titik' => 0,
            'selesai' => 0,
            'per_jenis' => [],
            'kontrol' => ['n' => 0, 'bukan' => 0, 'anomali' => 0, 'tidak_pasti' => 0, 'fn_kontrol' => null],
            'pergeseran' => ['dx' => [], 'dy' => [], 'rmse_x' => null, 'rmse_y' => null, 'rmse_r' => null,
                'ce95' => null, 'median_besar' => null, 'arah' => []],
            'letak_adm' => ['di_dalam' => 0, 'desa_lain' => 0, 'melintasi' => 0, 'tidak_pasti' => 0],
            'per_surveyor' => [],
            'ditandai_cepat' => [],
            'cek_silang_kantah' => null,
        ];
    }
}
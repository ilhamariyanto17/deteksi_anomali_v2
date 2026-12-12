<?php

namespace App\Services\Penilaian;

use App\Models\Kantah;
use App\Models\PenilaianKantah;
use App\Models\PenugasanPenilaian;
use App\Models\SamplingBatch;
use App\Models\User;
use App\Support\JenisPenilaian;
use App\Support\Penilaian\Penanganan;
use App\Support\Penilaian\PenilaianGagal;
use App\Support\Penilaian\Statistik;
use App\Support\Penilaian\Tingkat;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Logika Penilaian Ahli Kantah (spesifikasi A.3 – A.4).
 *
 * ATURAN BUTA — dijaga di satu tempat ini, bukan di controller:
 *  - tidak ada keluaran `is_kontrol`, `is_ganda`, `grup_klaim`, maupun
 *    keputusan penilai lain pada antrian, progres, detail klaim;
 *  - klaim Kantah lain dijawab 404 (bukan 403) supaya keberadaannya tidak bocor. Di KANTAH YANG SAMA, validator
 *    mana pun boleh mengerjakan klaim validator lain lewat /mulai atau /nilai (penilai_id berpindah ke yang
 *    mengerjakan); yang sudah dinilai tidak. Item ganda tidak dapat dikerjakan oleh orang yang memegang/menilai
 *    baris pasangannya;
 *  - urutan antrian = kolom `urutan` (acak saat sampling), sama untuk semua pengguna;
 *  - hanya validator/admin yang mendapat rekap (memuat kontrol dan kappa).
 */
class PenilaianKantahService
{
    private const TOLERANSI_DURASI_DETIK = 2;

    public function __construct(private TingkatKlaimService $tingkat) {}

    /** Seed yang sedang dikerjakan pengguna ini (pilihannya sendiri); null bila belum memilih. */
    public function batchTerpilih(?User $u = null): ?SamplingBatch
    {
        return SamplingBatch::terpilihUntuk('kantah', $u);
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
        return DB::table('penugasan_penilaian as p')
            ->leftJoin('kantah as k', 'k.id', '=', 'p.kantah_id')
            ->leftJoin('users as pn', 'pn.id', '=', 'p.penilai_id')
            // Klasifikasi ubahan penilai: non-admin hanya melihat milik sendiri (penilaian orang lain tetap buta).
            ->leftJoin('penilaian_kantah as pk', function ($j) use ($u) {
                $j->on('pk.penugasan_id', '=', 'p.id');
                if (! $u->isAdmin()) {
                    $j->where('pk.penilai_id', '=', $u->id);
                }
            })
            ->where('p.batch_id', $batch->id)
            ->when($this->batasKantah($u) !== null, fn ($q) => $q->where('p.kantah_id', $this->batasKantah($u)));
    }

    /**
     * Filter kantah dari klien dapat berupa id, kode, nama, atau slug nama
     * (mis. "kota-tasikmalaya"). Nilai yang tidak dikenali DIABAIKAN (bukan
     * mengosongkan hasil), karena konfigurasi bawaan UI bisa berbeda dengan data.
     */
    private function kantahId(?string $nilai): ?int
    {
        $nilai = $nilai === null ? '' : trim($nilai);
        if ($nilai === '') {
            return null;
        }
        $kecil = mb_strtolower($nilai);
        foreach (Kantah::query()->get(['id', 'kode', 'nama']) as $k) {
            if ((string) $k->id === $nilai || mb_strtolower((string) $k->kode) === $kecil
                || mb_strtolower((string) $k->nama) === $kecil || Str::slug((string) $k->nama) === $kecil) {
                return (int) $k->id;
            }
        }

        return null;
    }

    /**
     * Antrian terfilter. Saringan: jenis, tingkat (usulan), desa, status, keputusan, penilai (nama validator), kantah.
     * Tiap baris memuat usulan tingkat keparahan (lihat Tingkat); UI menyembunyikannya kecuali "Tampilkan tingkat"
     * dinyalakan, supaya penilaian tetap buta terhadap kelas usulan. Skor model, penanda kontrol, dan penanda
     * ganda tetap TIDAK keluar.
     *
     * @param  array{jenis?:?string,tingkat?:?string,desa?:?string,status?:?string,keputusan?:?string,penilai?:?string,kantah?:?string}  $f
     * @return array{items:array<int,array<string,mixed>>,total:int,opsi:array{desa:array<int,string>}}
     */
    public function antrian(User $u, array $f = []): array
    {
        $batch = $this->batchTerpilih($u);
        if (! $batch) {
            return ['items' => [], 'total' => 0, 'opsi' => ['desa' => []], 'batch' => null];
        }

        // Pilihan desa/kelurahan = seluruh desa yang terlihat oleh pengguna (sebelum saringan desa/tingkat diterapkan).
        $desa = $this->kueriAntrian($u, $batch)->whereNotNull('p.desa')->where('p.desa', '<>', '')
            ->distinct()->orderBy('p.desa')->pluck('p.desa')->all();

        $q = $this->kueriAntrian($u, $batch)
            ->leftJoin('shp_features as f', 'f.id', '=', 'p.feature_id');
        $this->terapkanFilter($q, $u, $f);

        $baris = $q->orderBy('p.urutan')->orderBy('p.penilai_id')->orderBy('p.id')
            ->get(['p.id', 'p.feature_id', 'p.nib', 'p.jenis', 'p.desa', 'p.status_antrian', 'p.durasi_detik', 'p.penilai_id', 'p.mulai_pada', 'p.selesai_pada',
                'k.nama as kantah', 'pn.username as penilai', 'f.luas_su', 'pk.penanganan_penilai']);

        // Klasifikasi penanganan diturunkan dari jenis (murah). Usulan TINGKAT (hitung irisan geometri) hanya
        // dihitung bila klien masih mengirim saringan `tingkat` (kompatibilitas); antrian biasa tidak menanggungnya.
        $saringan = $this->saringanTingkat($f);
        $tingkat = $saringan !== null ? $this->tingkat->untukBaris($baris) : [];

        $items = [];
        foreach ($baris as $r) {
            $t = [];
            if ($saringan !== null) {
                $t = $tingkat[TingkatKlaimService::kunci((string) $r->feature_id, $r->jenis)] ?? Tingkat::hitung($r->jenis, []);
                if (! Tingkat::cocok($t, $saringan)) {
                    continue;
                }
            }
            $items[] = [
                'id' => 'K-'.$r->id,
                'nib' => $r->nib,
                'jenis' => $r->jenis,
                'jenis_label' => JenisPenilaian::label($r->jenis),
                'kantah' => $r->kantah,
                'desa' => $r->desa,
                'ada_su' => trim((string) $r->luas_su) !== '',
                'penilai' => $r->penilai,
                'milik_sendiri' => (int) $r->penilai_id === (int) $u->id,
                'status_antrian' => $r->status_antrian,
                'durasi_detik' => $r->durasi_detik === null ? null : (int) $r->durasi_detik,
                'mulai_pada' => $r->mulai_pada ? Carbon::parse($r->mulai_pada)->toIso8601String() : null,
                'selesai_pada' => $r->selesai_pada ? Carbon::parse($r->selesai_pada)->toIso8601String() : null,
            ] + Penanganan::hitung($r->jenis, $r->penanganan_penilai) + $t;
        }

        return ['items' => $items, 'total' => count($items), 'opsi' => ['desa' => $desa], 'batch' => $this->ringkasBatch($batch)];
    }

    /**
     * "Nilai berikutnya" menurut query yang sama dengan antrian: klaim Belum/Sedang dinilai pertama (urutan acak
     * sampling) milik pengguna (admin: mana pun), selain `kecuali`; bila jatah sendiri habis, klaim Belum milik
     * validator lain di Kantah yang sama. Tidak mengurutkan menurut tingkat, supaya urutan antrian tetap acak dan buta.
     *
     * @return array{id:?string,item:?array<string,mixed>}
     */
    public function berikutnya(User $u, array $f = []): array
    {
        $kecuali = isset($f['kecuali']) ? (string) $f['kecuali'] : null;
        $items = $this->antrian($u, $f)['items'];
        $kandidat = fn (array $a) => $a['id'] !== $kecuali && in_array($a['status_antrian'], ['belum', 'sedang'], true);

        // 1) Jatah sendiri lebih dulu (admin: baris mana pun).
        foreach ($items as $a) {
            if ($kandidat($a) && ($u->isAdmin() || $a['milik_sendiri'])) {
                return ['id' => $a['id'], 'item' => $a];
            }
        }
        // 2) Jatah sendiri habis: lanjut ke klaim validator lain di Kantah yang sama yang masih bebas, supaya dua
        //    validator saling melanjutkan. Baris dipilih menurut urutan antrian; yang tidak dapat diambil dilewati.
        if (! $u->isAdmin()) {
            foreach ($items as $a) {
                if ($kandidat($a) && $a['status_antrian'] === 'belum') {
                    $p = PenugasanPenilaian::query()->find((int) PenugasanPenilaian::idDariKode($a['id']));
                    if ($p && $this->dapatDiambilAlih($u, $p)) {
                        return ['id' => $a['id'], 'item' => $a];
                    }
                }
            }
        }

        return ['id' => null, 'item' => null];
    }

    /** Nilai saringan tingkat yang sah, atau null (tidak memfilter). */
    private function saringanTingkat(array $f): ?string
    {
        $t = $f['tingkat'] ?? null;

        return is_string($t) && in_array($t, Tingkat::SARINGAN, true) ? $t : null;
    }

    private function terapkanFilter(Builder $q, User $u, array $f): void
    {
        if (! empty($f['jenis']) && JenisPenilaian::valid($f['jenis'])) {
            $q->where('p.jenis', $f['jenis']);
        }
        if (! empty($f['status']) && in_array($f['status'], JenisPenilaian::STATUS_ANTRIAN, true)) {
            $q->where('p.status_antrian', $f['status']);
        }
        if (! empty($f['desa']) && is_string($f['desa'])) {
            $q->where('p.desa', $f['desa']);
        }
        if (! empty($f['keputusan']) && in_array($f['keputusan'], JenisPenilaian::KEPUTUSAN_KANTAH, true)) {
            $q->whereIn('p.id', DB::table('penilaian_kantah')->where('keputusan', $f['keputusan'])->select('penugasan_id'));
        }
        if (! empty($f['penilai'])) {
            $q->where('pn.username', $f['penilai']);
        }
        if (! empty($f['penanganan']) && in_array($f['penanganan'], Penanganan::SARINGAN, true)) {
            $this->saringPenanganan($q, $f['penanganan']);
        }
        if (($kid = $this->kantahId($f['kantah'] ?? null)) !== null) {
            $q->where('p.kantah_id', $kid);
        }
    }

    /**
     * Klasifikasi penanganan = pilihan penilai bila ada, selain itu klasifikasi sistem menurut jenis anomali.
     * "diubah_penilai" = penilai memilih klasifikasi yang berbeda dari sistem.
     */
    private function saringPenanganan(Builder $q, string $kode): void
    {
        if ($kode === 'diubah_penilai') {
            $q->whereNotNull('pk.penanganan_penilai')->where(function ($w) {
                foreach (Penanganan::PETA_JENIS as $jenis => $sistem) {
                    $w->orWhere(fn ($x) => $x->where('p.jenis', $jenis)->where('pk.penanganan_penilai', '<>', $sistem));
                }
            });

            return;
        }
        $jenis = Penanganan::jenisUntuk($kode);
        $q->where(function ($w) use ($kode, $jenis) {
            $w->where('pk.penanganan_penilai', $kode);
            $w->orWhere(function ($x) use ($jenis) {
                $x->whereNull('pk.penanganan_penilai');
                $jenis === [] ? $x->whereRaw('1 = 0') : $x->whereIn('p.jenis', $jenis);
            });
        });
    }

    /**
     * Memanaskan cache usulan tingkat untuk seluruh antrian; mengembalikan jumlah klaim yang belum terhitung
     * (jatah waktu per panggilan terbatas). Dipakai `php artisan penilaian:hangatkan-tingkat`.
     * `$batch` null = seed yang sedang dipilih $u.
     */
    public function hangatkanTingkat(User $u, ?SamplingBatch $batch = null): int
    {
        $batch ??= $this->batchTerpilih($u);
        if (! $batch) {
            return 0;
        }
        $baris = $this->kueriAntrian($u, $batch)->get(['p.feature_id', 'p.jenis']);

        return collect($this->tingkat->untukBaris($baris))->filter(fn ($h) => ! empty($h['tingkat_tertunda']))->count();
    }

    /**
     * Progres: HANYA jumlah (total/selesai), tidak ada keputusan. "Selesai"
     * mencakup status selesai dan ragu (keduanya sudah dinilai).
     *
     * @return array{per_jenis:array<int,array<string,mixed>>,per_penilai:array<int,array<string,mixed>>}
     */
    public function progres(User $u, ?string $kantah = null): array
    {
        $batch = $this->batchTerpilih($u);
        if (! $batch) {
            return ['per_jenis' => [], 'per_penilai' => []];
        }
        $q = $this->kueriAntrian($u, $batch);
        $this->terapkanFilter($q, $u, ['kantah' => $kantah]);

        $perJenis = [];
        $perPenilai = [];
        foreach ($q->get(['p.jenis', 'p.status_antrian', 'pn.username as penilai']) as $r) {
            $selesai = in_array($r->status_antrian, ['selesai', 'ragu'], true) ? 1 : 0;
            $perJenis[$r->jenis] ??= ['total' => 0, 'selesai' => 0];
            $perJenis[$r->jenis]['total']++;
            $perJenis[$r->jenis]['selesai'] += $selesai;
            $nama = $r->penilai ?? '(belum ditugaskan)';
            $perPenilai[$nama] ??= ['total' => 0, 'selesai' => 0];
            $perPenilai[$nama]['total']++;
            $perPenilai[$nama]['selesai'] += $selesai;
        }

        $hasilJenis = [];
        foreach (JenisPenilaian::semua() as $kode) {
            if (isset($perJenis[$kode])) {
                $hasilJenis[] = ['jenis' => $kode, 'jenis_label' => JenisPenilaian::label($kode)] + $perJenis[$kode];
            }
        }
        ksort($perPenilai);
        $hasilPenilai = [];
        foreach ($perPenilai as $nama => $v) {
            $hasilPenilai[] = ['penilai' => $nama] + $v;
        }

        return ['per_jenis' => $hasilJenis, 'per_penilai' => $hasilPenilai];
    }

    // ------------------------------------------------------------ akses per klaim

    /**
     * Ambil penugasan menurut kode "K-123".
     *
     * @param  bool  $hanyaPemilik  true = wajib milik $u (untuk mengubah data); false = pemilik, atau
     *                              validator/admin (untuk melihat).
     * @param  bool  $ambilAlih     true (hanya /mulai dan /nilai) = validator Kantah yang sama boleh mengerjakan klaim
     *                              validator lain yang belum dinilai (lihat dapatDiambilAlih); `penilai_id`
     *                              berpindah ke yang mengerjakan, sehingga progres/rekap per penilai tetap sesuai.
     * @param  bool  $pindahkan     false = hanya memeriksa hak ambil alih, `penilai_id` TIDAK dipindah. Dipakai saat
     *                              sekadar MEMBUKA klaim (/mulai) atau melepasnya (/batal): kepemilikan baru berpindah
     *                              saat penilaian disimpan. Jika pembukaan sudah memindahkan penilai_id, validator yang
     *                              hanya melihat-lihat tanpa menyimpan tertulis memegang baris itu dan, pada item ganda,
     *                              terkunci dari baris pasangannya.
     */
    public function ambil(User $u, string $kode, bool $hanyaPemilik, bool $kunci = false, bool $ambilAlih = false, bool $pindahkan = true): PenugasanPenilaian
    {
        $id = PenugasanPenilaian::idDariKode($kode);
        $q = PenugasanPenilaian::query()->where('id', (int) $id);
        if ($kunci) {
            $q->lockForUpdate();
        }
        $p = $id ? $q->first() : null;
        if ($p && ($kid = $this->batasKantah($u)) !== null && (int) $p->kantah_id !== $kid) {
            $p = null; // klaim Kantah lain: dijawab 404, keberadaannya tidak bocor
        }
        if (! $p) {
            throw new PenilaianGagal('Klaim tidak ditemukan.', 404);
        }

        // Melihat: semua validator Kantah ini. Mengubah: pemilik atau admin (superuser); atau, khusus /mulai & /nilai,
        // validator Kantah yang sama (pembagian awal saat sampling hanyalah penugasan awal, bukan kunci: validator di
        // Kantah yang sama boleh mengerjakan klaim satu sama lain).
        if ($hanyaPemilik && (int) $p->penilai_id !== (int) $u->id && ! $u->isAdmin()) {
            if (! $ambilAlih) {
                throw new PenilaianGagal('Klaim tidak ditemukan.', 404);
            }
            if (! $this->dapatDiambilAlih($u, $p)) {
                throw new PenilaianGagal('Klaim ini sudah dinilai atau tidak dapat Anda kerjakan.', 409);
            }
            if ($pindahkan) {
                $p->update(['penilai_id' => $u->id]); // baris sudah terkunci (lockForUpdate) di dalam transaksi pemanggil
            }
        }

        return $p;
    }

    /**
     * Boleh mengerjakan klaim ini? Pemilik, atau klaim yang dapat diambil alih. Admin tidak dihitung di sini
     * (admin selalu lolos lewat ambil()), supaya penanda `milik_sendiri` di layar admin tidak berubah.
     */
    public function dapatDikerjakan(User $u, PenugasanPenilaian $p): bool
    {
        if ($u->isAdmin()) {
            return (int) $p->penilai_id === (int) $u->id;
        }

        return (int) $p->penilai_id === (int) $u->id || $this->dapatDiambilAlih($u, $p);
    }

    /**
     * Alasan klaim ini tidak dapat diisi pengguna (untuk ditampilkan di layar), atau null bila boleh dikerjakan
     * atau pengguna adalah admin. Hanya memberi tahu keadaan milik pengguna sendiri: tidak membocorkan siapa
     * penilai lain atau keputusannya (aturan buta).
     */
    public function alasanTerkunci(User $u, PenugasanPenilaian $p): ?string
    {
        if ($u->isAdmin() || $this->dapatDikerjakan($u, $p)) {
            return null;
        }
        if (PenilaianKantah::query()->where('penugasan_id', $p->id)->exists()) {
            return 'Klaim ini sudah dinilai.';
        }
        if ($p->is_ganda && $p->grup_klaim) {
            return 'Klaim ini adalah penilaian ganda: baris pasangannya sudah Anda pegang atau Anda nilai. Penilai kedua harus orang lain.';
        }

        return 'Klaim ini tidak dapat Anda kerjakan.';
    }

    /**
     * Klaim milik validator lain di Kantah yang sama dapat dikerjakan siapa pun, selama belum dinilai (penilaian
     * yang sudah tersimpan tidak dapat ditimpa). Untuk item ganda, pengambil tidak boleh sudah memegang/menilai baris
     * pasangannya, supaya dua penilaian pada satu item tetap oleh dua orang berbeda (kappa antar-penilai terjaga) dan
     * penilai tidak baru gagal di tahap simpan. Kantah yang sama sudah dijamin oleh ambil() (batasKantah).
     */
    private function dapatDiambilAlih(User $u, PenugasanPenilaian $p): bool
    {
        if (PenilaianKantah::query()->where('penugasan_id', $p->id)->exists()) {
            return false;
        }
        if ($p->is_ganda && $p->grup_klaim) {
            $pasangan = PenugasanPenilaian::query()
                ->where('batch_id', $p->batch_id)->where('grup_klaim', $p->grup_klaim)->where('id', '<>', $p->id)
                ->get(['id', 'penilai_id']);
            if ($pasangan->contains(fn ($x) => (int) $x->penilai_id === (int) $u->id)) {
                return false;
            }
            if (PenilaianKantah::query()->whereIn('penugasan_id', $pasangan->pluck('id'))->where('penilai_id', $u->id)->exists()) {
                return false;
            }
        }

        return true;
    }

    /** Klaim hanya dapat dikerjakan bila batch-nya sudah berisi sampel (bukan draf). Seed lain yang tidak sedang dipilih tetap boleh. */
    private function pastikanBatchSiap(PenugasanPenilaian $p): void
    {
        if (! SamplingBatch::query()->siap()->whereKey($p->batch_id)->exists()) {
            throw new PenilaianGagal('Seed penilaian ini belum siap atau sudah dihapus.', 409);
        }
    }

    /**
     * Status + tanggal proses penilaian untuk layar penilaian. `penilaian_sendiri` (keputusan yang sudah
     * disimpan) HANYA dikirim ke pemiliknya: keputusan penilai lain tetap tidak pernah terlihat (aturan buta).
     *
     * @return array<string,mixed>
     */
    public function jejak(User $u, PenugasanPenilaian $p): array
    {
        $iso = fn ($v) => $v ? Carbon::parse($v)->toIso8601String() : null;
        $n = (int) $p->penilai_id === (int) $u->id
            ? PenilaianKantah::query()->where('penugasan_id', $p->id)->first()
            : null;

        return [
            'status_antrian' => $p->status_antrian,
            'mulai_pada' => $iso($p->mulai_pada),
            'selesai_pada' => $iso($p->selesai_pada),
            'penilaian_sendiri' => $n ? [
                'keputusan' => $n->keputusan,
                'penyebab' => $n->penyebab,
                'keyakinan' => $n->keyakinan,
                'komentar' => $n->komentar,
                'penanganan_penilai' => $n->penanganan_penilai,
                'durasi_detik' => $n->durasi_detik,
                'disimpan_pada' => $iso($n->disimpan_pada),
            ] : null,
        ];
    }

    /** Buka klaim: Belum -> Sedang dinilai (mulai_pada diset server). Idempotent. */
    public function mulai(User $u, string $kode): array
    {
        return DB::transaction(function () use ($u, $kode) {
            $p = $this->ambil($u, $kode, true, true, true, false); // membuka klaim tidak memindahkan penilai_id
            $this->pastikanBatchSiap($p);
            if ($p->status_antrian === 'belum') {
                $p->update(['status_antrian' => 'sedang', 'mulai_pada' => now()]);
            }

            return ['ok' => true, 'status' => $p->status_antrian];
        });
    }

    /** "‹ Antrian" tanpa menyimpan: Sedang dinilai -> Belum. Tidak berpengaruh pada klaim yang sudah dinilai. */
    public function batal(User $u, string $kode): array
    {
        return DB::transaction(function () use ($u, $kode) {
            $p = $this->ambil($u, $kode, true, true, true, false); // klaim yang dibuka lewat ambil alih juga dapat dilepas
            $this->pastikanBatchSiap($p);
            if ($p->status_antrian === 'sedang') {
                $p->update(['status_antrian' => 'belum', 'mulai_pada' => null]);
            }

            return ['ok' => true, 'status' => $p->status_antrian];
        });
    }

    /**
     * Simpan penilaian. Satu penugasan = satu penilaian (tidak dapat ditimpa).
     *
     * Durasi: nilai klien dipakai untuk tampilan, tetapi DIBATASI oleh waktu
     * server sejak klaim dibuka (mulai_pada) — klien tidak bisa melaporkan
     * durasi lebih panjang dari yang sebenarnya. Durasi < 5 detik otomatis
     * ditandai untuk ditinjau validator.
     *
     * @param  array{keputusan:string,penyebab?:?string,keyakinan:int,komentar?:?string,durasi_detik?:?int,dimulai_pada?:?string}  $d
     * @return array{ok:bool,penilaian_id:int,status_antrian:string}
     */
    public function nilai(User $u, string $kode, array $d): array
    {
        return DB::transaction(function () use ($u, $kode, $d) {
            $p = $this->ambil($u, $kode, true, true, true);
            $this->pastikanBatchSiap($p);
            if (PenilaianKantah::query()->where('penugasan_id', $p->id)->exists()) {
                throw new PenilaianGagal('Klaim ini sudah dinilai dan tidak dapat diubah.', 409);
            }
            // Penilaian ganda harus oleh dua orang berbeda: karena validator boleh menilai baris mana pun,
            // satu orang tidak boleh menilai kedua baris dari item ganda yang sama (merusak kappa antar-penilai).
            if ($p->is_ganda && $p->grup_klaim && PenilaianKantah::query()
                ->where('batch_id', $p->batch_id)->where('penilai_id', $u->id)
                ->whereIn('penugasan_id', PenugasanPenilaian::query()->where('batch_id', $p->batch_id)->where('grup_klaim', $p->grup_klaim)->pluck('id'))
                ->exists()) {
                throw new PenilaianGagal('Anda sudah menilai klaim ini pada penugasan ganda; penilai kedua harus orang lain.', 409);
            }

            $sekarang = now();
            $durasi = isset($d['durasi_detik']) ? (int) $d['durasi_detik'] : null;
            $mulai = $p->mulai_pada;
            if ($mulai) {
                $server = max(0, $sekarang->getTimestamp() - $mulai->getTimestamp());
                if ($durasi === null || $durasi > $server + self::TOLERANSI_DURASI_DETIK) {
                    $durasi = $server;
                }
            } elseif ($durasi === null) {
                throw new PenilaianGagal('durasi_detik wajib diisi bila klaim belum dibuka lewat /mulai.', 422);
            } elseif (! empty($d['dimulai_pada'])) {
                $mulai = Carbon::parse($d['dimulai_pada']);
            }

            $n = PenilaianKantah::create([
                'penugasan_id' => $p->id,
                'batch_id' => $p->batch_id,
                'feature_id' => $p->feature_id,
                'jenis' => $p->jenis,
                'penilai_id' => $u->id,
                'keputusan' => $d['keputusan'],
                'penyebab' => $d['penyebab'] ?? null,
                'keyakinan' => (int) $d['keyakinan'],
                'komentar' => $d['komentar'] ?? null,
                'penanganan_penilai' => $d['penanganan_penilai'] ?? null,
                'durasi_detik' => $durasi,
                'ditandai_cepat' => JenisPenilaian::terlaluCepat($durasi),
                'dimulai_pada' => $mulai,
                'disimpan_pada' => $sekarang,
            ]);

            $status = JenisPenilaian::statusAntrianDariKeputusan($d['keputusan']);
            $p->update(['status_antrian' => $status, 'selesai_pada' => $sekarang, 'durasi_detik' => $durasi]);

            return ['ok' => true, 'penilaian_id' => $n->id, 'status_antrian' => $status];
        });
    }

    // -------------------------------------------------------------------- rekap

    /**
     * Rekap untuk validator/admin. Satuan hitung = KLAIM unik: pada item ganda,
     * keputusan RESMI = penilaian yang lebih dulu disimpan (supaya satu klaim
     * tidak dihitung dua kali pada proporsi); kappa memakai kedua penilaian.
     * Bidang kontrol dikeluarkan dari statistik klaim dan dilaporkan terpisah.
     *
     * Bagian `kpi` dan `pecahan` (per jenis, tingkat, desa, penilai, keputusan) dihitung ulang dari QUERY
     * aktif `$f` (jenis, tingkat, desa, status, penilai, keputusan). Bagian lain (`per_jenis`, `per_penilai`,
     * `ditandai_cepat`, `ringkasan`, termasuk kappa dan bidang kontrol) tetap menghitung seluruh batch
     * sebagai kendali mutu validator.
     *
     * @param  array{jenis?:?string,tingkat?:?string,desa?:?string,status?:?string,penilai?:?string,keputusan?:?string}  $f
     * @return array<string,mixed>
     */
    public function rekap(?string $batchId = null, ?User $u = null, array $f = []): array
    {
        $batch = $batchId
            ? SamplingBatch::query()->where('metode', 'kantah')->find($batchId)
            : ($this->batchTerpilih($u) ?? SamplingBatch::query()->where('metode', 'kantah')->orderByDesc('created_at')->orderByDesc('id')->first());
        if (! $batch) {
            return ['batch_id' => null, 'per_jenis' => [], 'per_penilai' => [], 'ditandai_cepat' => [], 'ringkasan' => $this->ringkasanKosong()]
                + $this->pecahanKosong($f);
        }

        $unit = static fn ($r) => ($r->is_ganda && $r->grup_klaim) ? 'g:'.$r->grup_klaim : 'p:'.($r->pid ?? $r->id);

        // Seluruh klaim sampel pada batch (untuk "sampel" per jenis).
        $sampel = [];
        $kidRekap = $this->batasKantah($u);
        foreach (DB::table('penugasan_penilaian')->where('batch_id', $batch->id)->when($kidRekap !== null, fn ($q) => $q->where('kantah_id', $kidRekap))->get(['id', 'jenis', 'is_kontrol', 'is_ganda', 'grup_klaim']) as $r) {
            $sampel[$r->jenis][$unit($r)] = (bool) $r->is_kontrol;
        }

        $baris = DB::table('penilaian_kantah as n')
            ->join('penugasan_penilaian as p', 'p.id', '=', 'n.penugasan_id')
            ->leftJoin('users as u', 'u.id', '=', 'n.penilai_id')
            ->where('p.batch_id', $batch->id)
            ->when($kidRekap !== null, fn ($q) => $q->where('p.kantah_id', $kidRekap))
            ->orderBy('n.disimpan_pada')->orderBy('n.id')
            ->get(['p.id as pid', 'p.jenis', 'p.nib', 'p.is_kontrol', 'p.is_ganda', 'p.grup_klaim', 'n.keputusan',
                'n.durasi_detik', 'n.ditandai_cepat', 'u.username']);

        $grup = [];
        foreach ($baris as $r) {
            $grup[$r->jenis][$unit($r)][] = $r;
        }

        $perJenis = [];
        $kontrolN = $kontrolAnomali = $pasanganTotal = 0;
        foreach (JenisPenilaian::semua() as $jenis) {
            if (! isset($sampel[$jenis])) {
                continue;
            }
            $h = ['jenis' => $jenis, 'jenis_label' => JenisPenilaian::label($jenis),
                'sampel' => count(array_filter($sampel[$jenis], fn ($kontrol) => ! $kontrol)),
                'dinilai' => 0, 'terkonfirmasi' => 0, 'bukan' => 0, 'ragu_dokumen' => 0, 'ragu_lapangan' => 0,
                'kappa' => null, 'n_ganda' => 0, 'kontrol_n' => 0, 'kontrol_anomali' => 0];
            $pasangan = [];
            foreach ($grup[$jenis] ?? [] as $baris2) {
                $resmi = $baris2[0];
                if ((bool) $resmi->is_kontrol) {
                    $h['kontrol_n']++;
                    $h['kontrol_anomali'] += $resmi->keputusan === 'terkonfirmasi' ? 1 : 0;
                } else {
                    $h['dinilai']++;
                    $h[$resmi->keputusan]++;
                }
                if (count($baris2) >= 2) {
                    $pasangan[] = [$baris2[0]->keputusan, $baris2[1]->keputusan];
                }
            }
            $h['n_ganda'] = count($pasangan);
            $h['kappa'] = Statistik::kappa($pasangan);
            $h['tingkat_konfirmasi'] = Statistik::wilson($h['terkonfirmasi'], $h['terkonfirmasi'] + $h['bukan']);
            $h['fn_kontrol'] = Statistik::wilson($h['kontrol_anomali'], $h['kontrol_n']);
            $kontrolN += $h['kontrol_n'];
            $kontrolAnomali += $h['kontrol_anomali'];
            $pasanganTotal += $h['n_ganda'];
            $perJenis[] = $h;
        }

        $perPenilai = [];
        $cepat = [];
        foreach ($baris as $r) {
            $nama = $r->username ?? '(dihapus)';
            $perPenilai[$nama] ??= ['penilai' => $nama, 'dinilai' => 0, 'terkonfirmasi' => 0, 'bukan' => 0, 'ragu' => 0, 'ditandai_cepat' => 0, '_durasi' => 0, '_n' => 0];
            $x = &$perPenilai[$nama];
            $x['dinilai']++;
            $x[match ($r->keputusan) { 'terkonfirmasi' => 'terkonfirmasi', 'bukan' => 'bukan', default => 'ragu' }]++;
            if ($r->durasi_detik !== null) {
                $x['_durasi'] += (int) $r->durasi_detik;
                $x['_n']++;
            }
            if ($r->ditandai_cepat) {
                $x['ditandai_cepat']++;
                if (count($cepat) < 200) {
                    $cepat[] = ['id' => 'K-'.$r->pid, 'nib' => $r->nib, 'jenis' => $r->jenis, 'jenis_label' => JenisPenilaian::label($r->jenis),
                        'penilai' => $nama, 'durasi_detik' => (int) $r->durasi_detik];
                }
            }
            unset($x);
        }
        ksort($perPenilai);
        $perPenilai = array_values(array_map(function ($x) {
            $x['rata_durasi_detik'] = $x['_n'] ? (int) round($x['_durasi'] / $x['_n']) : null;
            unset($x['_durasi'], $x['_n']);

            return $x;
        }, $perPenilai));

        return $this->pecahan($batch, $u, $f) + [
            'batch_id' => $batch->id,
            'seed' => $batch->seed,
            'per_jenis' => $perJenis,
            'per_penilai' => $perPenilai,
            'ditandai_cepat' => $cepat,
            'ringkasan' => [
                'klaim_dinilai' => array_sum(array_column($perJenis, 'dinilai')),
                'kontrol_dinilai' => $kontrolN,
                'kontrol_anomali' => $kontrolAnomali,
                'fn_kontrol' => Statistik::wilson($kontrolAnomali, $kontrolN),
                'pasangan_ganda' => $pasanganTotal,
            ],
        ];
    }

    // ------------------------------------------------- rekap terpecah (query aktif)

    private const LABEL_KEPUTUSAN = [
        'terkonfirmasi' => 'Terkonfirmasi', 'bukan' => 'Bukan anomali',
        'ragu_dokumen' => 'Ragu dokumen', 'ragu_lapangan' => 'Ragu lapangan', 'belum' => 'Belum diisi',
    ];
    private const URUTAN_TINGKAT = ['berat', 'sedang', 'ringan', 'tidak_terhitung', 'tidak_diklasifikasi'];

    private function pecahanKosong(array $f): array
    {
        return ['query' => $this->queryRekap($f), 'kpi' => $this->barisAgregat(), 'pecahan' => ['jenis' => [], 'tingkat' => [], 'desa' => [], 'penilai' => [], 'keputusan' => []]];
    }

    /** @return array{jenis:?string,tingkat:?string,desa:?string,status:?string,penilai:?string,keputusan:?string} */
    private function queryRekap(array $f): array
    {
        $teks = fn ($k) => isset($f[$k]) && is_string($f[$k]) && $f[$k] !== '' ? $f[$k] : null;
        $dalam = fn ($k, array $sah) => ($v = $teks($k)) !== null && in_array($v, $sah, true) ? $v : null;

        return [
            'jenis' => $dalam('jenis', JenisPenilaian::semua()),
            'tingkat' => $dalam('tingkat', Tingkat::SARINGAN),
            'desa' => $teks('desa'),
            'status' => $dalam('status', JenisPenilaian::STATUS_ANTRIAN),
            'penilai' => $teks('penilai'),
            'keputusan' => $dalam('keputusan', JenisPenilaian::KEPUTUSAN_KANTAH),
        ];
    }

    private function barisAgregat(): array
    {
        return ['jumlah' => 0, 'dinilai' => 0, 'terkonfirmasi' => 0, 'bukan' => 0, 'ragu_dokumen' => 0, 'ragu_lapangan' => 0, 'belum' => 0, 'tertahan' => 0];
    }

    /**
     * KPI + lima tabel pecahan dari klaim unik (bidang kontrol dikeluarkan; item ganda dihitung SATU kali dengan
     * keputusan resmi = penilaian yang lebih dulu disimpan, sama dengan statistik lain di rekap ini).
     *
     * @return array{query:array,kpi:array,pecahan:array}
     */
    private function pecahan(SamplingBatch $batch, ?User $u, array $f): array
    {
        $query = $this->queryRekap($f);
        $kid = $this->batasKantah($u);
        $baris = DB::table('penugasan_penilaian as p')
            ->leftJoin('users as pn', 'pn.id', '=', 'p.penilai_id')
            ->leftJoin('penilaian_kantah as n', 'n.penugasan_id', '=', 'p.id')
            ->where('p.batch_id', $batch->id)->where('p.is_kontrol', false)
            ->when($kid !== null, fn ($q) => $q->where('p.kantah_id', $kid))
            ->orderBy('p.id')
            ->get(['p.id', 'p.feature_id', 'p.jenis', 'p.desa', 'p.is_ganda', 'p.grup_klaim', 'p.status_antrian',
                'pn.username as penilai', 'n.keputusan', 'n.disimpan_pada']);

        // Satu unit = satu klaim; pada item ganda, penilaian paling awal menjadi keputusan resmi.
        $unit = [];
        foreach ($baris as $r) {
            $k = ($r->is_ganda && $r->grup_klaim) ? 'g:'.$r->grup_klaim : 'p:'.$r->id;
            $x = &$unit[$k];
            $x ??= ['feature_id' => (string) $r->feature_id, 'jenis' => $r->jenis, 'desa' => $r->desa ?: '(tanpa desa)',
                'penilai' => $r->penilai ?? '(belum ditugaskan)', 'status_antrian' => 'belum', 'keputusan' => null, '_waktu' => null];
            if ($r->keputusan !== null && ($x['_waktu'] === null || (string) $r->disimpan_pada < $x['_waktu'])) {
                $x['keputusan'] = $r->keputusan;
                $x['_waktu'] = (string) $r->disimpan_pada;
                $x['penilai'] = $r->penilai ?? '(dihapus)';
            }
            if ($r->status_antrian === 'sedang' && $x['keputusan'] === null) {
                $x['status_antrian'] = 'sedang';
            }
            unset($x);
        }

        $tingkat = $this->tingkat->untukBaris(array_values($unit));
        $kpi = $this->barisAgregat();
        $kelompok = ['jenis' => [], 'tingkat' => [], 'desa' => [], 'penilai' => [], 'keputusan' => []];

        foreach ($unit as $x) {
            $t = $tingkat[TingkatKlaimService::kunci($x['feature_id'], $x['jenis'])] ?? Tingkat::hitung($x['jenis'], []);
            if ($x['keputusan'] !== null) {
                $x['status_antrian'] = JenisPenilaian::statusAntrianDariKeputusan($x['keputusan']);
            }
            if (($query['jenis'] && $x['jenis'] !== $query['jenis'])
                || ($query['desa'] && $x['desa'] !== $query['desa'])
                || ($query['status'] && $x['status_antrian'] !== $query['status'])
                || ($query['penilai'] && $x['penilai'] !== $query['penilai'])
                || ($query['keputusan'] && $x['keputusan'] !== $query['keputusan'])
                || ! Tingkat::cocok($t, $query['tingkat'])) {
                continue;
            }

            $kt = Tingkat::kunci($t);
            $kep = $x['keputusan'] ?? 'belum';
            $kunciKel = ['jenis' => $x['jenis'], 'tingkat' => $kt, 'desa' => $x['desa'], 'penilai' => $x['penilai'], 'keputusan' => $kep];
            $label = ['jenis' => JenisPenilaian::label($x['jenis']), 'tingkat' => Tingkat::LABEL[$kt] ?? $kt, 'desa' => $x['desa'], 'penilai' => $x['penilai'], 'keputusan' => self::LABEL_KEPUTUSAN[$kep]];

            foreach (['jenis', 'tingkat', 'desa', 'penilai', 'keputusan'] as $dim) {
                $h = &$kelompok[$dim][$kunciKel[$dim]];
                $h ??= [$dim => $kunciKel[$dim], 'label' => $label[$dim]] + $this->barisAgregat() + ['per_tingkat' => []];
                $this->tambahkan($h, $kep, $t, $kt);
                unset($h);
            }
            $this->tambahkan($kpi, $kep, $t, $kt);
        }

        $urut = [
            'jenis' => fn ($a, $b) => array_search($a['jenis'], JenisPenilaian::semua(), true) <=> array_search($b['jenis'], JenisPenilaian::semua(), true),
            'tingkat' => fn ($a, $b) => array_search($a['tingkat'], self::URUTAN_TINGKAT, true) <=> array_search($b['tingkat'], self::URUTAN_TINGKAT, true),
            'desa' => fn ($a, $b) => strcmp($a['desa'], $b['desa']),
            'penilai' => fn ($a, $b) => strcmp($a['penilai'], $b['penilai']),
            'keputusan' => fn ($a, $b) => array_search($a['keputusan'], array_keys(self::LABEL_KEPUTUSAN), true) <=> array_search($b['keputusan'], array_keys(self::LABEL_KEPUTUSAN), true),
        ];
        $pecahan = [];
        foreach ($kelompok as $dim => $baris2) {
            $daftar = array_values($baris2);
            usort($daftar, $urut[$dim]);
            $pecahan[$dim] = $daftar;
        }

        return ['query' => $query, 'kpi' => $kpi, 'pecahan' => $pecahan];
    }

    /** Tambah satu klaim ke baris agregat (dan pecahan per tingkat di dalamnya, bila ada). */
    private function tambahkan(array &$h, string $kep, array $t, string $kt): void
    {
        $h['jumlah']++;
        if (! empty($t['tahan_prioritas'])) {
            $h['tertahan']++;
        }
        if ($kep === 'belum') {
            $h['belum']++;
        } else {
            $h['dinilai']++;
            $h[$kep]++;
        }
        if (array_key_exists('per_tingkat', $h)) {
            $pt = &$h['per_tingkat'][$kt];
            $pt ??= ['jumlah' => 0, 'terkonfirmasi' => 0, 'bukan' => 0];
            $pt['jumlah']++;
            if ($kep === 'terkonfirmasi' || $kep === 'bukan') {
                $pt[$kep]++;
            }
            unset($pt);
        }
    }

    private function ringkasanKosong(): array
    {
        return ['klaim_dinilai' => 0, 'kontrol_dinilai' => 0, 'kontrol_anomali' => 0, 'fn_kontrol' => null, 'pasangan_ganda' => 0];
    }
}
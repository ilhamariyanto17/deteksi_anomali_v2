<?php

namespace App\Services\Sampling;

use App\Models\SamplingBatch;
use App\Models\SamplingBatchLog;
use App\Models\PenugasanPenilaian;
use App\Models\TemuanTambahan;
use App\Models\TitikLapangan;
use App\Models\User;
use App\Support\JenisPenilaian;
use App\Support\Sampling\Alokasi;
use App\Support\Sampling\SamplingGagal;
use App\Support\Sampling\SeededRandom;
use Illuminate\Support\Facades\DB;

/**
 * Sampling Survei Lapangan, modifikasi (spesifikasi B.1):
 *  - hanya Shift dan Di Luar ADM (30–40 titik per jenis), + bidang kontrol;
 *  - sampel acak terstratifikasi dari deteksi otomatis (wajib);
 *  - opsional: klaim "Ragu – perlu lapangan" dari Penilaian Kantah dihitung
 *    dalam target (sumber = impor_kantah), sisanya acak;
 *  - dikelompokkan per desa agar perjalanan efisien; seed disimpan.
 *
 * Bidang tanpa koordinat pusat tidak dapat dijadikan titik dan tidak ikut populasi.
 */
class SamplingLapanganService extends SamplingDasar
{
    /**
     * @param  array{seed:int,target:array<string,int>,jumlah_kontrol?:int,impor_ragu_kantah?:bool,surveyor_ids?:int[]|null}  $p
     * @return array<string,mixed>
     */
    public function jalankan(array $p, ?User $oleh = null, bool $simulasi = false, ?int $kantahId = null): array
    {
        $seed = (int) $p['seed'];
        $jumlahKontrol = max(0, (int) ($p['jumlah_kontrol'] ?? 10));
        $impor = (bool) ($p['impor_ragu_kantah'] ?? false);
        $imporUsulan = (bool) ($p['impor_usulan_kantah'] ?? false);

        $target = [];
        foreach ($p['target'] as $jenis => $n) {
            if (! in_array($jenis, JenisPenilaian::JENIS_LAPANGAN, true)) {
                throw new SamplingGagal("Survei Lapangan hanya untuk jenis Shift dan Di Luar ADM, bukan: {$jenis}", 422);
            }
            if ((int) $n > 0) {
                $target[$jenis] = (int) $n;
            }
        }
        $jenisList = array_values(array_filter(JenisPenilaian::JENIS_LAPANGAN, fn ($j) => isset($target[$j])));
        if ($jenisList === []) {
            throw new SamplingGagal('Target sampel kosong: isi jumlah titik Shift dan/atau Di Luar ADM.', 422);
        }

        $rng = new SeededRandom($seed);
        $peringatan = [];
        $kandidatImpor = $impor ? $this->populasi->raguLapangan($jenisList, $kantahId) : [];

        // 1. Titik klaim per jenis: impor Kantah dulu, sisanya acak per kantah.
        $titik = [];
        $perJenis = [];
        $dipakai = [];
        foreach ($jenisList as $jenis) {
            $pop = $this->populasi->jumlahPerKantah($jenis, true);
            if ($kantahId !== null) {
                $pop = array_intersect_key($pop, [$kantahId => true]); // batch milik satu Kantah
            }
            $totalPop = array_sum($pop);
            $n = min($target[$jenis], $totalPop);
            if ($totalPop === 0) {
                $peringatan[] = JenisPenilaian::label($jenis).': tidak ada bidang dengan koordinat, dilewati.';
            } elseif ($target[$jenis] > $totalPop) {
                $peringatan[] = JenisPenilaian::label($jenis).": target {$target[$jenis]} melebihi populasi {$totalPop}; seluruh populasi diambil.";
            }

            $impDipilih = [];
            if ($impor && $n > 0) {
                $kandidat = $rng->fork("impor:{$jenis}")->shuffle($kandidatImpor[$jenis] ?? []);
                $impDipilih = array_slice($kandidat, 0, $n);
            }
            $rinci = $this->populasi->rincian($impDipilih);
            $impPerKantah = [];
            foreach ($impDipilih as $fid) {
                $kid = (int) ($rinci[$fid]->kid ?? 0);
                $impPerKantah[$kid] = ($impPerKantah[$kid] ?? 0) + 1;
                $titik[] = ['feature_id' => $fid, 'kid' => $kid, 'jenis' => $jenis, 'sumber' => 'impor_kantah'];
                $dipakai[$fid] = true;
            }

            $sisa = $n - count($impDipilih);
            $popSisa = [];
            foreach ($pop as $kid => $jumlah) {
                $popSisa[$kid] = max(0, $jumlah - ($impPerKantah[$kid] ?? 0));
            }
            $alokasi = Alokasi::proporsional($sisa, $popSisa, $popSisa);
            foreach ($alokasi as $kid => $nk) {
                if ($nk <= 0) {
                    continue;
                }
                $ids = array_values(array_filter(
                    $this->populasi->idPerKantah($jenis, $kid, true),
                    fn ($id) => ! isset($dipakai[$id])
                ));
                foreach (array_slice($rng->fork("pilih:{$jenis}:{$kid}")->shuffle($ids), 0, $nk) as $fid) {
                    $titik[] = ['feature_id' => $fid, 'kid' => $kid, 'jenis' => $jenis, 'sumber' => 'acak'];
                    $dipakai[$fid] = true;
                }
            }

            $perJenis[$jenis] = [
                'jenis' => $jenis,
                'jenis_label' => JenisPenilaian::label($jenis),
                'populasi' => $totalPop,
                'target' => $target[$jenis],
                'terpilih' => $n,
                'impor_kantah' => count($impDipilih),
                'acak' => $n - count($impDipilih),
                'kontrol' => 0,
            ];
        }

        $totalKlaim = count($titik);
        if ($totalKlaim === 0 && ! $imporUsulan) {
            throw new SamplingGagal('Populasi kosong: tidak ada bidang Shift/Di Luar ADM berkoordinat untuk disampel.', 422);
        }

        // 1b. Usulan Kantah berstatus "Disetujui" (temuan tambahan): bukan sampel acak, di luar target, dilaporkan terpisah.
        $usulan = $imporUsulan ? $this->kandidatUsulan($kantahId, $dipakai, $peringatan) : [];
        foreach ($usulan as $u) {
            $titik[] = ['feature_id' => $u['feature_id'], 'kid' => $u['kid'], 'jenis' => $u['jenis'], 'sumber' => 'impor_usulan', 'temuan_id' => $u['temuan_id']];
            $dipakai[$u['feature_id']] = true;
        }
        $totalKlaim = count($titik);
        if ($totalKlaim === 0) {
            throw new SamplingGagal('Populasi kosong: tidak ada bidang Shift/Di Luar ADM berkoordinat untuk disampel dan tidak ada usulan yang dapat diimpor.', 422);
        }

        // 2. Kontrol: tanpa anomali, diutamakan di desa yang sudah masuk sampel, disamarkan sebagai jenis klaim.
        $rincianKlaim = $this->populasi->rincian(array_column($titik, 'feature_id'));
        if ($jumlahKontrol > 0) {
            $desaSampel = [];
            foreach ($titik as $t) {
                $d = $rincianKlaim[$t['feature_id']]->desa ?? null;
                if ($d !== null && $d !== '') {
                    $desaSampel[$d] = true;
                }
            }
            $kidSampel = array_values(array_unique(array_column($titik, 'kid')));
            sort($kidSampel);
            // Ambil dulu kandidat di desa sampel saja (jauh lebih kecil); seluruh bidang tanpa anomali
            // baru dimuat bila kandidat dalam desa kurang dari jumlah kontrol. Hasilnya sama persis
            // dengan memuat semuanya lalu memisahkan dalam/luar desa.
            $dalamDesa = $luarDesa = [];
            foreach ($this->populasi->kandidatKontrol($kidSampel, true, array_keys($desaSampel)) as $c) {
                if (isset($desaSampel[$c['desa'] ?? ''])) {
                    $dalamDesa[] = $c;
                } else {
                    $luarDesa[] = $c;
                }
            }
            if (count($dalamDesa) < $jumlahKontrol) {
                $dalamDesa = $luarDesa = [];
                foreach ($this->populasi->kandidatKontrol($kidSampel, true) as $c) {
                    if (isset($desaSampel[$c['desa'] ?? ''])) {
                        $dalamDesa[] = $c;
                    } else {
                        $luarDesa[] = $c;
                    }
                }
            }
            $kolam = array_merge(
                $rng->fork('kontrol:dalam')->shuffle($dalamDesa),
                $rng->fork('kontrol:luar')->shuffle($luarDesa)
            );

            $kuota = Alokasi::proporsional($jumlahKontrol, array_map(fn ($j) => $j['terpilih'], $perJenis));
            foreach ($jenisList as $jenis) {
                for ($i = 0; $i < ($kuota[$jenis] ?? 0); $i++) {
                    $c = array_shift($kolam);
                    if ($c === null) {
                        $peringatan[] = 'Bidang kontrol kurang: tidak cukup bidang tanpa anomali berkoordinat.';
                        break 2;
                    }
                    $titik[] = ['feature_id' => $c['id'], 'kid' => $c['kid'], 'jenis' => $jenis, 'sumber' => 'kontrol'];
                    $perJenis[$jenis]['kontrol']++;
                }
            }
        }
        $totalKontrol = count($titik) - $totalKlaim;
        $rincian = $rincianKlaim + $this->populasi->rincian(array_column(array_slice($titik, $totalKlaim), 'feature_id'));

        // 3. Petugas survei (validator): klaster desa utuh ke satu petugas, beban diseimbangkan.
        $surveyor = $this->daftarPengguna('validator', $p['surveyor_ids'] ?? null, $kantahId);
        $sids = array_keys($surveyor);
        if ($sids === []) {
            $peringatan[] = 'Belum ada penilai aktif untuk survei lapangan: titik belum ditugaskan.';
        }
        $klaster = [];
        foreach ($titik as $i => $t) {
            $desa = $rincian[$t['feature_id']]->desa ?? null;
            $klaster[($desa === null || $desa === '') ? '(tanpa desa)' : $desa][] = $i;
        }
        ksort($klaster);
        $namaKlaster = array_keys($klaster);
        $urutKlaster = $rng->fork('klaster')->shuffle($namaKlaster); // urutan kunjungan
        $peringkatKlaster = array_flip($urutKlaster);
        $besar = $namaKlaster;
        usort($besar, fn ($a, $b) => [count($klaster[$b]), $peringkatKlaster[$a]] <=> [count($klaster[$a]), $peringkatKlaster[$b]]);

        $beban = array_fill_keys($sids, 0);
        $peringkatSurveyor = array_flip($rng->fork('seri')->shuffle($sids));
        $milik = []; // desa => surveyor_id
        foreach ($besar as $desa) {
            if ($sids === []) {
                $milik[$desa] = null;
                continue;
            }
            $urut = $sids;
            usort($urut, fn ($a, $b) => [$beban[$a], $peringkatSurveyor[$a]] <=> [$beban[$b], $peringkatSurveyor[$b]]);
            $milik[$desa] = $urut[0];
            $beban[$urut[0]] += count($klaster[$desa]);
        }

        $urutan = [];
        $hitung = [];
        foreach ($urutKlaster as $desa) {
            $sid = $milik[$desa] ?? 0;
            foreach ($rng->fork("dalam:{$desa}")->shuffle($klaster[$desa]) as $i) {
                $hitung[$sid] = ($hitung[$sid] ?? 0) + 1;
                $urutan[$i] = ['surveyor_id' => $milik[$desa], 'urutan' => $hitung[$sid]];
            }
        }

        $ringkasKlaster = [];
        foreach ($klaster as $desa => $indeks) {
            $baris = ['desa' => $desa, 'shift' => 0, 'luar_adm' => 0, 'kontrol' => 0];
            foreach ($indeks as $i) {
                $baris[$titik[$i]['jenis']]++;
                if ($titik[$i]['sumber'] === 'kontrol') {
                    $baris['kontrol']++;
                }
            }
            $ringkasKlaster[] = $baris;
        }

        $ringkasan = [
            'batch_id' => null,
            'simulasi' => $simulasi,
            'seed' => $seed,
            'total_titik' => count($titik),
            'total_kontrol' => $totalKontrol,
            'impor_usulan' => count($usulan),
            'per_jenis' => array_values($perJenis),
            'klaster' => $ringkasKlaster,
            'per_surveyor' => array_map(
                fn ($sid) => ['surveyor_id' => $sid, 'nama' => $surveyor[$sid], 'jumlah' => $beban[$sid]],
                $sids
            ),
            'peringatan' => $peringatan,
        ];

        if ($simulasi) {
            return $ringkasan;
        }

        return DB::transaction(function () use ($ringkasan, $titik, $urutan, $rincian, $target, $jumlahKontrol, $impor, $imporUsulan, $seed, $oleh, $p, $kantahId) {
            $draf = $this->ambilDraf($p['draft_id'] ?? null, 'lapangan', $kantahId);
            $batchId = $draf?->id ?? $this->idBatchBerikutnya('LAP');

            $this->simpanBatch($draf, $batchId, [
                'metode' => 'lapangan',
                'kantah_id' => $kantahId,
                'seed' => $seed,
                'target' => $target,
                'jumlah_kontrol' => $jumlahKontrol,
                'impor_ragu_kantah' => $impor,
                'impor_usulan_kantah' => $imporUsulan,
                'klaster' => 'desa',
                'strata' => ['kantah', 'jenis'],
                'status' => 'siap',
                'pemilik_id' => null,
                'dibuat_oleh' => $oleh?->id,
                'nama' => ($p['nama'] ?? null) ?: $draf?->nama,
                'asal_id' => $draf?->asal_id,
            ]);

            // ID titik unik lintas batch: T-00001, T-00002, ...
            $terakhir = TitikLapangan::query()->where('id', 'like', 'T-%')->orderByDesc('id')->value('id');
            $no = $terakhir ? ((int) substr($terakhir, 2)) : 0;

            $sekarang = now();
            $rows = [];
            $tautan = []; // temuan_id => id titik (usulan yang diimpor)
            foreach ($titik as $i => $t) {
                $r = $rincian[$t['feature_id']];
                $idTitik = 'T-'.str_pad((string) (++$no), 5, '0', STR_PAD_LEFT);
                if (isset($t['temuan_id'])) {
                    $tautan[$t['temuan_id']] = $idTitik;
                }
                $rows[] = [
                    'id' => $idTitik,
                    'batch_id' => $batchId,
                    'feature_id' => $t['feature_id'],
                    'dataset_id' => $r->dataset_id,
                    'kantah_id' => $t['kid'] ?: null,
                    'nib' => $r->nib,
                    'desa' => $r->desa,
                    'kecamatan' => $r->kecamatan,
                    'lat' => $r->lat,
                    'lon' => $r->lon,
                    'sumber' => $t['sumber'],
                    'jenis_tampil' => $t['jenis'],
                    'surveyor_id' => $urutan[$i]['surveyor_id'],
                    'urutan' => $urutan[$i]['urutan'],
                    'status_antrian' => 'belum',
                    'created_at' => $sekarang,
                    'updated_at' => $sekarang,
                ];
            }
            foreach (array_chunk($rows, 500) as $potong) {
                TitikLapangan::query()->insert($potong);
            }
            foreach ($tautan as $temuanId => $idTitik) {
                TemuanTambahan::query()->whereKey($temuanId)->whereNull('titik_lapangan_id')->update(['titik_lapangan_id' => $idTitik]);
            }
            if (DB::getDriverName() === 'pgsql') {
                DB::statement('UPDATE titik_lapangan SET geom = ST_SetSRID(ST_MakePoint(lon, lat), 4326) WHERE batch_id = ?', [$batchId]);
            }

            SamplingBatchLog::create([
                'batch_id' => $batchId,
                'user_id' => $oleh?->id,
                'aksi' => 'dibuat',
                'payload' => [
                    'seed' => $seed,
                    'target' => $target,
                    'jumlah_kontrol' => $jumlahKontrol,
                    'impor_ragu_kantah' => $impor,
                    'impor_usulan_kantah' => $imporUsulan,
                    'impor_usulan' => count($tautan),
                    'total_titik' => $ringkasan['total_titik'],
                    'total_kontrol' => $ringkasan['total_kontrol'],
                ],
            ]);

            // Pembuat langsung mengerjakan seed barunya; seed lain (termasuk milik rekan satu Kantah) tidak berubah.
            $this->pilihkanUntuk($oleh, 'lapangan', $batchId);

            return ['batch_id' => $batchId, 'simulasi' => false] + $ringkasan;
        });
    }

    /**
     * Usulan Kantah berstatus "disetujui" yang belum diimpor, dipetakan ke bidang sumbernya (dataset klaim asal + NIB).
     * Dilewati (dengan peringatan) bila bidang tidak ditemukan, tanpa koordinat, atau sudah ada di sampel batch ini.
     *
     * @param  array<string,bool>  $dipakai
     * @param  string[]  $peringatan
     * @return array<int,array{temuan_id:string,feature_id:string,kid:int,jenis:string}>
     */
    private function kandidatUsulan(?int $kantahId, array $dipakai, array &$peringatan): array
    {
        $temuan = TemuanTambahan::query()->where('status_usulan', 'disetujui')->whereNull('titik_lapangan_id')
            ->when($kantahId !== null, fn ($q) => $q->where('kantah_id', $kantahId))
            ->whereIn('jenis_anomali', JenisPenilaian::JENIS_LAPANGAN)->orderBy('id')->get();
        $hasil = [];
        $lewat = 0;
        foreach ($temuan as $t) {
            $pid = PenugasanPenilaian::idDariKode($t->klaim_asal_id);
            $asal = $pid ? PenugasanPenilaian::query()->find($pid, ['id', 'dataset_id', 'kantah_id']) : null;
            $fid = $asal ? DB::table('shp_features')->where('dataset_id', $asal->dataset_id)->where('nib', $t->nib)->whereNotNull('center_lat')->whereNotNull('center_lng')->value('id') : null;
            if ($fid === null || isset($dipakai[$fid])) {
                $lewat++;

                continue;
            }
            $dipakai[$fid] = true; // dua usulan pada bidang yang sama tidak diimpor ganda
            $hasil[] = ['temuan_id' => $t->id, 'feature_id' => $fid, 'kid' => (int) $asal->kantah_id, 'jenis' => $t->jenis_anomali];
        }
        if ($lewat > 0) {
            $peringatan[] = "{$lewat} usulan disetujui dilewati (bidang tidak ditemukan, tanpa koordinat, atau sudah ada di sampel).";
        }

        return $hasil;
    }
}

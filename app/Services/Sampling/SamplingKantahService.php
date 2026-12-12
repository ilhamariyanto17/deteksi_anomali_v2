<?php

namespace App\Services\Sampling;

use App\Models\PenugasanPenilaian;
use App\Models\SamplingBatch;
use App\Models\SamplingBatchLog;
use App\Models\User;
use App\Support\JenisPenilaian;
use App\Support\Sampling\Alokasi;
use App\Support\Sampling\SamplingGagal;
use App\Support\Sampling\SeededRandom;
use Illuminate\Support\Facades\DB;

/**
 * Sampling Penilaian Ahli Kantah (spesifikasi A.1):
 *  - stratified random per Kantah × jenis anomali, alokasi proporsional populasi;
 *  - ~10% bidang kontrol (tanpa anomali) disisipkan sebagai klaim biasa;
 *  - ~15% item penilaian ganda, selalu ke dua penilai berbeda;
 *  - urutan antrian diacak per penilai; seed disimpan sehingga dapat direproduksi.
 *
 * Definisi jumlah (selaras tampilan UI paket):
 *   total klaim  = Σ min(target_jenis, populasi_jenis)
 *   kontrol      = round(total klaim × proporsi_kontrol)   (tambahan di atas klaim)
 *   item ganda   = round(total klaim × proporsi_ganda)     (dipilih dari klaim+kontrol)
 *   penugasan    = klaim + kontrol + item ganda            (tiap ganda = 2 baris)
 */
class SamplingKantahService extends SamplingDasar
{
    /**
     * @param  array{seed:int,target:array<string,int>,proporsi_kontrol?:float,proporsi_ganda?:float,penilai_ids?:int[]|null}  $p
     * @return array<string,mixed> ringkasan (batch_id = null bila simulasi)
     */
    public function jalankan(array $p, ?User $oleh = null, bool $simulasi = false, ?int $kantahId = null): array
    {
        $seed = (int) $p['seed'];
        $propKontrol = (float) ($p['proporsi_kontrol'] ?? 0.10);
        $propGanda = (float) ($p['proporsi_ganda'] ?? 0.15);
        $datasetIds = self::normalDataset($p['dataset_ids'] ?? null); // null = semua project
        if ($datasetIds === []) {
            throw new SamplingGagal('Pilih minimal satu project.', 422);
        }
        $this->populasi->batasiDataset($datasetIds);
        $target = [];
        foreach ($p['target'] as $jenis => $n) {
            if (! JenisPenilaian::valid((string) $jenis)) {
                throw new SamplingGagal("Jenis anomali tidak dikenal: {$jenis}", 422);
            }
            if ((int) $n > 0) {
                $target[$jenis] = (int) $n;
            }
        }
        // Urutan kanonis supaya hasil tidak bergantung urutan kunci di request.
        $jenisList = array_values(array_filter(JenisPenilaian::semua(), fn ($j) => isset($target[$j])));
        if ($jenisList === []) {
            throw new SamplingGagal('Target sampel kosong: isi minimal satu jenis anomali.', 422);
        }

        $rng = new SeededRandom($seed);
        $namaKantah = $this->populasi->namaKantah();
        $peringatan = [];

        // 1. Klaim anomali: stratified per jenis × kantah.
        $item = [];
        $perJenis = [];
        foreach ($jenisList as $jenis) {
            $pop = $this->populasi->jumlahPerKantah($jenis);
            if ($kantahId !== null) {
                $pop = array_intersect_key($pop, [$kantahId => true]); // batch milik satu Kantah
            }
            $totalPop = array_sum($pop);
            $n = min($target[$jenis], $totalPop);
            if ($totalPop === 0) {
                $peringatan[] = JenisPenilaian::label($jenis).': tidak ada bidang berstatus anomali ini, dilewati.';
            } elseif ($target[$jenis] > $totalPop) {
                $peringatan[] = JenisPenilaian::label($jenis).": target {$target[$jenis]} melebihi populasi {$totalPop}; seluruh populasi diambil.";
            }

            $alokasi = Alokasi::proporsional($n, $pop, $pop);
            $rincianKantah = [];
            foreach ($pop as $kid => $populasiKantah) {
                $nk = $alokasi[$kid] ?? 0;
                if ($nk > 0) {
                    $ids = $rng->fork("pilih:{$jenis}:{$kid}")->shuffle($this->populasi->idPerKantah($jenis, $kid));
                    foreach (array_slice($ids, 0, $nk) as $fid) {
                        $item[] = ['feature_id' => $fid, 'kid' => $kid, 'jenis' => $jenis, 'kontrol' => false];
                    }
                }
                $rincianKantah[] = [
                    'kantah_id' => $kid ?: null,
                    'kantah' => $namaKantah[$kid] ?? "Kantah {$kid}",
                    'populasi' => $populasiKantah,
                    'terpilih' => $nk,
                ];
            }
            $perJenis[$jenis] = [
                'jenis' => $jenis,
                'jenis_label' => JenisPenilaian::label($jenis),
                'populasi' => $totalPop,
                'target' => $target[$jenis],
                'terpilih' => $n,
                'kontrol' => 0,
                'per_kantah' => $rincianKantah,
            ];
        }

        $totalKlaim = count($item);
        if ($totalKlaim === 0) {
            throw new SamplingGagal('Populasi kosong: tidak ada bidang anomali yang dapat disampel.', 422);
        }

        // 2. Bidang kontrol: tanpa anomali, disamarkan sebagai jenis klaim di strata yang sama.
        $nKontrol = $this->dariProporsi($totalKlaim, $propKontrol);
        $kontrolPerJenis = Alokasi::proporsional(
            $nKontrol,
            array_map(fn ($j) => $j['terpilih'], $perJenis)
        );
        $kolam = []; // kid => daftar id kandidat yang sudah diacak (dikonsumsi bertahap)
        $kandidat = $nKontrol > 0 ? $this->populasi->kandidatKontrol($kantahId !== null ? [$kantahId] : null) : [];
        $perKantahKandidat = [];
        foreach ($kandidat as $c) {
            $perKantahKandidat[$c['kid']][] = $c;
        }
        foreach ($jenisList as $jenis) {
            $qj = $kontrolPerJenis[$jenis] ?? 0;
            if ($qj === 0) {
                continue;
            }
            $bobotKantah = [];
            foreach ($perJenis[$jenis]['per_kantah'] as $r) {
                $bobotKantah[$r['kantah_id'] ?? 0] = $r['terpilih'];
            }
            foreach (Alokasi::proporsional($qj, $bobotKantah) as $kid => $nk) {
                for ($i = 0; $i < $nk; $i++) {
                    if (! isset($kolam[$kid])) {
                        $kolam[$kid] = $rng->fork("kontrol:{$kid}")->shuffle($perKantahKandidat[$kid] ?? []);
                    }
                    $fid = $this->ambilKandidat($kolam[$kid], in_array($jenis, JenisPenilaian::KONTROL_BUTUH_SU, true));
                    if ($fid === null) {
                        $peringatan[] = 'Bidang kontrol kurang di '.($namaKantah[$kid] ?? "Kantah {$kid}").' untuk '.JenisPenilaian::label($jenis).': tidak cukup bidang tanpa anomali'.(in_array($jenis, JenisPenilaian::KONTROL_BUTUH_SU, true) ? ' yang memiliki data SU' : '').'.';
                        break;
                    }
                    $item[] = ['feature_id' => $fid, 'kid' => $kid, 'jenis' => $jenis, 'kontrol' => true];
                    $perJenis[$jenis]['kontrol']++;
                }
            }
        }
        $totalKontrol = count($item) - $totalKlaim;

        // 3. Penilai & penilaian ganda.
        $penilai = $this->daftarPengguna('validator', $p['penilai_ids'] ?? null, $kantahId);
        $pids = array_keys($penilai);
        $nGanda = $this->dariProporsi($totalKlaim, $propGanda);
        if ($nGanda > 0 && count($pids) < 2) {
            $peringatan[] = count($pids) === 0
                ? 'Belum ada penilai aktif: item belum ditugaskan dan penilaian ganda dilewati.'
                : 'Penilai aktif kurang dari 2: penilaian ganda dilewati.';
            $nGanda = 0;
        } elseif (count($pids) === 0) {
            $peringatan[] = 'Belum ada penilai aktif: item belum ditugaskan.';
        }
        $nGanda = min($nGanda, count($item));

        $gandaIdx = array_flip(array_slice($rng->fork('ganda')->shuffle(array_keys($item)), 0, $nGanda));
        $peringkat = array_flip($rng->fork('seri')->shuffle($pids)); // pemutus seri beban sama
        $beban = array_fill_keys($pids, 0);

        $baris = [];
        $grup = 0;
        foreach ($rng->fork('tugas')->shuffle(array_keys($item)) as $ix) {
            $it = $item[$ix];
            $ganda = isset($gandaIdx[$ix]);
            $terpilih = [];
            if ($pids !== []) {
                $urut = $pids;
                usort($urut, fn ($a, $b) => [$beban[$a], $peringkat[$a]] <=> [$beban[$b], $peringkat[$b]]);
                $terpilih = array_slice($urut, 0, $ganda ? 2 : 1);
            }
            $kodeGrup = $ganda ? 'G'.str_pad((string) (++$grup), 4, '0', STR_PAD_LEFT) : null;
            foreach ($terpilih === [] ? [null] : $terpilih as $pid) {
                if ($pid !== null) {
                    $beban[$pid]++;
                }
                $baris[] = $it + ['penilai_id' => $pid, 'ganda' => $ganda, 'grup' => $kodeGrup];
            }
        }

        // 4. Urutan antrian: acak per penilai.
        $perPenilai = [];
        foreach ($baris as $i => $b) {
            $perPenilai[$b['penilai_id'] ?? 0][] = $i;
        }
        ksort($perPenilai);
        foreach ($perPenilai as $pid => $indeks) {
            foreach ($rng->fork("urutan:{$pid}")->shuffle($indeks) as $no => $i) {
                $baris[$i]['urutan'] = $no + 1;
            }
        }

        $ringkasan = [
            'batch_id' => null,
            'simulasi' => $simulasi,
            'seed' => $seed,
            'total_klaim' => $totalKlaim,
            'total_kontrol' => $totalKontrol,
            'total_item_ganda' => $nGanda,
            'total_penugasan' => count($baris),
            'per_jenis' => array_values($perJenis),
            'per_penilai' => array_map(
                fn ($pid) => ['penilai_id' => $pid, 'nama' => $penilai[$pid], 'jumlah' => $beban[$pid]],
                $pids
            ),
            'peringatan' => $peringatan,
        ];

        if ($simulasi) {
            return $ringkasan;
        }

        return DB::transaction(function () use ($ringkasan, $baris, $target, $datasetIds, $propKontrol, $propGanda, $seed, $oleh, $p, $kantahId) {
            $draf = $this->ambilDraf($p['draft_id'] ?? null, 'kantah', $kantahId);
            $batchId = $draf?->id ?? $this->idBatchBerikutnya('KTH');

            $this->simpanBatch($draf, $batchId, [
                'metode' => 'kantah',
                'kantah_id' => $kantahId,
                'seed' => $seed,
                'target' => $target,
                'project_ids' => $datasetIds,
                'proporsi_kontrol' => $propKontrol,
                'proporsi_ganda' => $propGanda,
                'strata' => ['kantah', 'jenis'],
                'status' => 'siap',
                'pemilik_id' => null,
                'dibuat_oleh' => $oleh?->id,
                'nama' => ($p['nama'] ?? null) ?: $draf?->nama,
                'asal_id' => $draf?->asal_id,
            ]);

            $rincian = $this->populasi->rincian(array_column($baris, 'feature_id'));
            $sekarang = now();
            $rows = [];
            foreach ($baris as $b) {
                $r = $rincian[$b['feature_id']] ?? null;
                $kid = $b['kid'] ?: null;
                $rows[] = [
                    'batch_id' => $batchId,
                    'feature_id' => $b['feature_id'],
                    'dataset_id' => $r?->dataset_id,
                    'kantah_id' => $kid,
                    'nib' => $r?->nib,
                    'desa' => $r?->desa,
                    'kecamatan' => $r?->kecamatan,
                    'jenis' => $b['jenis'],
                    'is_kontrol' => $b['kontrol'],
                    'is_ganda' => $b['ganda'],
                    'grup_klaim' => $b['grup'],
                    'penilai_id' => $b['penilai_id'],
                    'urutan' => $b['urutan'],
                    'status_antrian' => 'belum',
                    'created_at' => $sekarang,
                    'updated_at' => $sekarang,
                ];
            }
            foreach (array_chunk($rows, 500) as $potong) {
                PenugasanPenilaian::query()->insert($potong);
            }

            SamplingBatchLog::create([
                'batch_id' => $batchId,
                'user_id' => $oleh?->id,
                'aksi' => 'dibuat',
                'payload' => [
                    'seed' => $seed,
                    'target' => $target,
                    'project_ids' => $datasetIds,
                    'total_klaim' => $ringkasan['total_klaim'],
                    'total_kontrol' => $ringkasan['total_kontrol'],
                    'total_item_ganda' => $ringkasan['total_item_ganda'],
                    'total_penugasan' => $ringkasan['total_penugasan'],
                ],
            ]);

            // Pembuat langsung mengerjakan seed barunya; seed lain (termasuk milik rekan satu Kantah) tidak berubah.
            $this->pilihkanUntuk($oleh, 'kantah', $batchId);

            return ['batch_id' => $batchId, 'simulasi' => false] + $ringkasan;
        });
    }

    /**
     * Rapikan daftar project: id unik (int). Bukan array = null (semua project); array kosong tetap kosong (ditolak).
     *
     * @return int[]|null
     */
    private static function normalDataset(mixed $v): ?array
    {
        if (! is_array($v)) {
            return null;
        }

        return array_values(array_unique(array_map('intval', $v)));
    }

    /**
     * Ambil kandidat kontrol pertama dari kolam (yang sudah diacak). Bila jenisnya
     * mensyaratkan data SU, lewati kandidat tanpa SU (tetap di kolam untuk jenis lain).
     *
     * @param  array<int,array{id:string,su:bool}>  $kolam
     */
    private function ambilKandidat(array &$kolam, bool $butuhSu): ?string
    {
        foreach ($kolam as $i => $c) {
            if (! $butuhSu || $c['su']) {
                unset($kolam[$i]);

                return $c['id'];
            }
        }

        return null;
    }
}

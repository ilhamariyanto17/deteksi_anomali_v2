<?php

namespace App\Console\Commands;

use App\Models\ShpFeature;
use App\Models\ShpFeatureValidasi;
use App\Support\PenandaDuplikat;
use App\Support\RingkasanBeranda;
use App\Support\ShpImportService;
use Illuminate\Console\Command;

/**
 * Hitung ulang jenis_anomali/status_anomali/tingkat_keparahan/kolom anomali_*
 * untuk baris yang SUDAH ADA di database (shp_features & shp_features_validasi),
 * memakai logika deteksiJenisAnomali() yang TERBARU (lihat perbaikan
 * "luas_tdk_sesuai_su" di ShpImportService) — TANPA perlu re-upload shapefile,
 * karena ketujuh kolom atribut mentahnya (overlap_ga, batas_adm, luas_su,
 * lu_tdk_wajib, non_bidang, bid_tdk_tepat, luas_seragam) sudah tersimpan apa
 * adanya di setiap baris sejak awal import.
 *
 * Jalankan setelah memperbarui logika deteksi anomali di ShpImportService,
 * supaya data yang sudah terlanjur diimpor SEBELUM perbaikan ikut diperbaiki,
 * tidak cuma data yang diimpor ulang/baru.
 *
 *   php artisan anomali:hitung-ulang                 (semua dataset, kedua tabel)
 *   php artisan anomali:hitung-ulang --dataset=12     (satu dataset_id saja)
 *   php artisan anomali:hitung-ulang --dry-run        (tampilkan jumlah baris yang AKAN berubah, tanpa menulis)
 */
class HitungUlangJenisAnomali extends Command
{
    protected $signature = 'anomali:hitung-ulang
        {--dataset= : Hanya proses satu dataset_id (kosongkan untuk semua dataset)}
        {--dry-run : Hanya hitung & tampilkan jumlah baris yang berubah, tanpa menyimpan}';

    protected $description = 'Hitung ulang jenis_anomali/status_anomali/tingkat_keparahan untuk baris shp_features & shp_features_validasi yang sudah ada, memakai logika deteksi anomali terbaru (tanpa perlu re-upload shapefile)';

    public function handle(ShpImportService $importer): int
    {
        $datasetId = $this->option('dataset');
        $dryRun = (bool) $this->option('dry-run');

        foreach ([
            ['label' => 'shp_features (checker)', 'model' => ShpFeature::class],
            ['label' => 'shp_features_validasi (validator)', 'model' => ShpFeatureValidasi::class],
        ] as $sisi) {
            $this->info("=== {$sisi['label']} ===");
            $this->prosesTabel($sisi['model'], $importer, $datasetId, $dryRun);
        }

        // Status/jenis anomali berubah -> ringkasan Beranda ikut dihitung ulang.
        if (! $dryRun) {
            $this->info('Memperbarui tabel ringkasan Beranda...');
            if ($datasetId !== null) {
                RingkasanBeranda::hitungDataset((int) $datasetId);
            } else {
                RingkasanBeranda::bangunUlangSemua();
            }
        }

        return self::SUCCESS;
    }

    private function prosesTabel(string $modelClass, ShpImportService $importer, ?string $datasetId, bool $dryRun): void
    {
        $query = $modelClass::query()->select([
            'id', 'dataset_id', 'luas_tertulis', 'luas_peta',
            'overlap_ga', 'batas_adm', 'luas_su', 'lu_tdk_wajib', 'non_bidang', 'bid_tdk_tepat', 'luas_seragam',
            'jenis_anomali', 'status_anomali', 'tingkat_keparahan', 'selisih_luas', 'selisih_persen',
            'anomali_id_duplikat', 'anomali_nib_duplikat', 'anomali_geometri_duplikat',
        ]);

        if ($datasetId !== null) {
            $query->where('dataset_id', (int) $datasetId);
        }

        // (Tahap 4) Segarkan tanda ID kembar LEBIH DULU (set-based, per dataset),
        // supaya perhitungan per-baris di bawah memakai tanda yang sudah benar.
        // Dilewati pada --dry-run karena ini menulis ke database.
        if (! $dryRun) {
            // Query terpisah (bukan clone $query): $query sudah punya select() kolom
            // eksplisit, dan pluck() tidak menimpanya — distinct jadi salah sasaran.
            $idDataset = $modelClass::query()
                ->when($datasetId !== null, fn ($q) => $q->where('dataset_id', (int) $datasetId))
                ->distinct()
                ->pluck('dataset_id');
            foreach ($idDataset as $idDs) {
                $hasil = PenandaDuplikat::tandai((new $modelClass())->getTable(), (int) $idDs);
                if ($hasil['ditandai'] > 0 || $hasil['dilepas'] > 0) {
                    $this->line("Dataset {$idDs}: duplikat ditandai {$hasil['ditandai']}, dilepas {$hasil['dilepas']}.");
                }
            }
        }

        $total = (clone $query)->count();
        if ($total === 0) {
            $this->line('Tidak ada baris untuk diproses.');

            return;
        }

        $bar = $this->output->createProgressBar($total);
        $jumlahBerubah = 0;

        $query->orderBy('id')->chunkById(1000, function ($baris) use ($importer, $dryRun, $bar, &$jumlahBerubah, $modelClass) {
            foreach ($baris as $f) {
                $luasTertulis = (float) ($f->luas_tertulis ?? 0);
                $luasPeta = (float) ($f->luas_peta ?? 0);

                [$selisih, $selisihPersen, $statusLuas, $tingkatLuas] = $importer->deteksiAnomaliLuas($luasTertulis, $luasPeta);

                [$jenisBaru, $statusBaru, $tingkatBaru] = $importer->deteksiJenisAnomali(
                    [
                        'overlap_ga' => $f->overlap_ga,
                        'batas_adm' => $f->batas_adm,
                        'luas_su' => $f->luas_su,
                        'lu_tdk_wajib' => $f->lu_tdk_wajib,
                        'non_bidang' => $f->non_bidang,
                        'bid_tdk_tepat' => $f->bid_tdk_tepat,
                        'luas_seragam' => $f->luas_seragam,
                    ],
                    $statusLuas,
                    $tingkatLuas
                );

                // Tanda duplikat (ID, NIB, geometri) bukan berasal dari atribut mentah, jadi
                // deteksiJenisAnomali() tidak mengenalnya — gabungkan kembali supaya tidak
                // terhapus saat hitung ulang.
                $kodeDuplikat = [];
                foreach (PenandaDuplikat::JENIS as $kodeDup => $spekDup) {
                    if ($f->{$spekDup['flag']}) {
                        $kodeDuplikat[] = $kodeDup;
                    }
                }
                if ($kodeDuplikat !== []) {
                    [$jenisBaru, $statusBaru, $tingkatBaru] = PenandaDuplikat::gabungkan($jenisBaru, $statusBaru, $tingkatBaru, $kodeDuplikat);
                }

                $jenisLama = $f->jenis_anomali ?? [];
                sort($jenisLama);
                $jenisBaruUrut = $jenisBaru;
                sort($jenisBaruUrut);

                $berubah = $jenisLama !== $jenisBaruUrut
                    || $f->status_anomali !== $statusBaru
                    || $f->tingkat_keparahan !== $tingkatBaru;

                if ($berubah) {
                    $jumlahBerubah++;

                    if (! $dryRun) {
                        $kolomAnomali = $importer->kolomBendaJenisAnomali($jenisBaru);
                        $modelClass::where('id', $f->id)->update([
                            'jenis_anomali' => $jenisBaru ? json_encode($jenisBaru) : null,
                            'status_anomali' => $statusBaru,
                            'tingkat_keparahan' => $tingkatBaru,
                            'selisih_luas' => $selisih,
                            'selisih_persen' => $selisihPersen,
                            ...$kolomAnomali,
                        ]);
                    }
                }

                $bar->advance();
            }
        });

        $bar->finish();
        $this->newLine();

        if ($dryRun) {
            $this->info("Dry-run: {$jumlahBerubah} dari {$total} baris AKAN berubah (belum disimpan).");
        } else {
            $this->info("Selesai: {$jumlahBerubah} dari {$total} baris diperbarui.");
        }
    }
}
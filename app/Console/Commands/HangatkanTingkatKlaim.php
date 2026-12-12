<?php

namespace App\Console\Commands;

use App\Models\SamplingBatch;
use App\Models\User;
use App\Services\Penilaian\PenilaianKantahService;
use Illuminate\Console\Command;

/**
 * Memanaskan cache usulan tingkat untuk antrian Penilaian Kantah, supaya permintaan pertama
 * pengguna tidak menanggung hitung irisan geometri. Jalankan sesudah sampling/ganti seed,
 * atau jadwalkan. Aman diulang: yang sudah ter-cache dilewati.
 */
class HangatkanTingkatKlaim extends Command
{
    protected $signature = 'penilaian:hangatkan-tingkat {--putaran=20 : Maksimum pengulangan (tiap putaran ±15 dtk kerja)}';

    protected $description = 'Hitung & simpan cache usulan tingkat untuk antrian semua seed Penilaian Kantah yang sudah siap';

    public function handle(PenilaianKantahService $service): int
    {
        $admin = User::query()->get()->first(fn ($u) => $u->isAdmin());
        if (! $admin) {
            $this->error('Tidak ada pengguna admin.');

            return self::FAILURE;
        }

        // Tidak ada lagi satu seed "aktif": semua seed siap dihangatkan, karena tiap pengguna dapat memilih seed berbeda.
        $semua = SamplingBatch::query()->siap()->where('metode', 'kantah')->orderBy('created_at')->orderBy('id')->get();
        if ($semua->isEmpty()) {
            $this->info('Belum ada seed Penilaian Kantah yang siap.');

            return self::SUCCESS;
        }

        $lengkap = true;
        foreach ($semua as $batch) {
            $selesai = false;
            for ($i = 1; $i <= (int) $this->option('putaran'); $i++) {
                $tertunda = $service->hangatkanTingkat($admin, $batch);
                $this->info("{$batch->id} putaran {$i}: tersisa {$tertunda} klaim.");
                if ($tertunda === 0) {
                    $selesai = true;

                    break;
                }
            }
            $lengkap = $lengkap && $selesai;
        }
        if (! $lengkap) {
            $this->warn('Belum lengkap; jalankan ulang perintah ini.');

            return self::SUCCESS;
        }
        $this->info('Cache tingkat lengkap.');

        return self::SUCCESS;
    }
}

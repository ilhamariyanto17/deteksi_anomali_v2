<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\ShpDataset;
use App\Models\ShpFeature;
use App\Models\ShpTitik;
use App\Models\ShpVektor;
use App\Services\ParadigmaHasilException;
use App\Services\ParadigmaHasilService;
use App\Support\ShpImportService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use Shapefile\Shapefile;
use Shapefile\ShapefileReader;
use ZipArchive;

/**
 * Data Plugin — mengirim hasil job PARADIGM-A langsung ke project sebagai Data Sebelum Cleansing.
 *
 * DATA PLUGIN (DATA SEBELUM CLEANSING) SELALU MASUK KE JALUR CHECKER (tabel shp_features, shp_titik dan
 * shp_vektor dengan tipe_data = 'checker'). Jalur validator (shp_features_validasi)
 * TIDAK PERNAH disentuh, apa pun tipe user yang memanggil.
 *
 * PROJECT TUJUAN DITENTUKAN OTOMATIS dari kolom KECAMATAN + KELURAHAN di layer persil:
 *   - wilayah itu sudah tersimpan di SATU project  -> project itu yang dipakai (data lama diganti)
 *   - wilayah itu belum tersimpan di mana pun      -> project baru, kodenya dari nama kelurahan
 *   - wilayah itu tersebar di LEBIH DARI SATU project -> ditolak (tidak ada penghapusan otomatis)
 *
 * Alur dua langkah:
 *   1. periksa : unduh layer persil, baca wilayahnya, tentukan project tujuan, balas ringkasan
 *                + token. File sementara disimpan sampai langkah 2 (supaya tidak unduh dua kali).
 *   2. simpan  : (user sudah mengonfirmasi) hapus data checker lama bila ada, lalu impor
 *                persil (shp_features) + poin_overlap_gap (shp_titik). Hapus + impor berada dalam
 *                SATU transaksi DB: kalau impor gagal, data lama kembali utuh.
 *
 * Seluruh validasi importer (kolom wajib, dst.) tetap berlaku karena memakai
 * ShpImportService::proses() yang sama dengan Impor Data.
 */
class ParadigmaCleansingController extends Controller
{
    private const TIPE_DATA = 'checker';

    private const LAYER_BIDANG = 'persil';

    private const LAYER_TITIK = 'poin_overlap_gap';

    private const TTL_MENIT = 120;

    public function __construct(
        private readonly ShpImportService $importer,
        private readonly ParadigmaHasilService $paradigma,
    ) {
    }

    // ------------------------------------------------------------------------------------
    // Langkah 1 — periksa
    // ------------------------------------------------------------------------------------

    public function periksa(Request $request): JsonResponse
    {
        $validator = Validator::make($request->all(), ['job_id' => ['required', 'string', 'max:64']]);
        if ($validator->fails()) {
            return response()->json(['message' => 'Data tidak valid', 'errors' => $validator->errors()], 422);
        }

        $user = $request->user();
        $jobId = (string) $request->input('job_id');

        @set_time_limit(0);
        $batasMemori = (int) ini_get('memory_limit');
        if ($batasMemori > 0 && $batasMemori < 1024) {
            @ini_set('memory_limit', '1024M');
        }

        // 1. Job harus selesai dan punya layer persil.
        try {
            $job = $this->paradigma->ambilJob($jobId, $user);
            if (($job['status'] ?? null) !== 'completed') {
                return response()->json(['message' => 'Job belum selesai; hasilnya belum bisa disimpan.'], 422);
            }

            $layerAda = collect($this->paradigma->daftarLayer($jobId, $user))->keyBy('name');
            if (! $layerAda->has(self::LAYER_BIDANG)) {
                return response()->json(['message' => "Hasil job tidak memiliki layer '".self::LAYER_BIDANG."'."], 422);
            }
            $jumlahBidang = (int) ($layerAda[self::LAYER_BIDANG]['feature_count'] ?? 0);
            $jumlahTitik = $layerAda->has(self::LAYER_TITIK) ? (int) ($layerAda[self::LAYER_TITIK]['feature_count'] ?? 0) : 0;

            $proyek = [];
            if (! empty($job['project_id'])) {
                try {
                    $proyek = $this->paradigma->ambilProyek((string) $job['project_id'], $user);
                } catch (ParadigmaHasilException) {
                    $proyek = [];
                }
            }
        } catch (ParadigmaHasilException $e) {
            return $this->galatLayanan($e);
        }

        $this->bersihkanSisaLama();

        // 2. Unduh persil dan baca wilayahnya (kecamatan + kelurahan).
        $token = Str::random(40);
        $folder = $this->folderToken($token);

        try {
            $zipBidang = $this->paradigma->unduhLayerShp($jobId, self::LAYER_BIDANG, $user, $folder);
            $pasangan = $this->bacaWilayah($zipBidang, $folder);
        } catch (ParadigmaHasilException $e) {
            $this->hapusFolder($folder);

            return $this->galatLayanan($e);
        } catch (\Throwable $e) {
            $this->hapusFolder($folder);
            Log::warning('Data Plugin: gagal membaca layer persil', ['job_id' => $jobId, 'error' => $e->getMessage()]);

            return response()->json(['message' => 'Layer persil tidak dapat dibaca: '.$e->getMessage()], 422);
        }

        if ($pasangan === []) {
            $this->hapusFolder($folder);

            return response()->json([
                'message' => 'Layer persil tidak memiliki kolom KELURAHAN yang terisi, sehingga project tujuan tidak dapat ditentukan.',
            ], 422);
        }

        // 3. Tentukan project tujuan dari wilayahnya.
        $pemegang = $this->pemegangWilayah($pasangan);
        if (count($pemegang) > 1) {
            $this->hapusFolder($folder);
            $daftar = collect($pemegang)->map(fn ($p) => "{$p['nama']} ({$p['kode']})")->implode(', ');

            return response()->json([
                'message' => "Wilayah pada hasil ini tersimpan di lebih dari satu project: {$daftar}. "
                    .'Tidak ada yang dihapus otomatis; rapikan data lama lewat menu Impor Data terlebih dahulu.',
            ], 409);
        }

        if (count($pemegang) === 1) {
            $dataset = ShpDataset::find($pemegang[0]['id']);
            $kode = $dataset->kode;
            $baru = false;
        } else {
            $kode = $this->kodeProjectBaru($pasangan, $proyek['name'] ?? null);
            $dataset = ShpDataset::where('kode', $kode)->first();
            $baru = true;
        }

        $ringkasan = $this->ringkasan($dataset, $kode);
        $kantahId = $dataset?->kantah_id ?: ($proyek['kantah_id'] ?? null);

        Cache::put($this->kunciToken($token), [
            'user_id' => $user->id,
            'job_id' => $jobId,
            'kode' => $kode,
            'nama' => $dataset?->nama ?: Str::headline($pasangan[0]['kel']),
            'kantah_id' => $kantahId,
            'ada_titik' => $jumlahTitik > 0,
        ], now()->addMinutes(self::TTL_MENIT));

        return response()->json([
            'token' => $token,
            'tujuan' => ['kode' => $kode, 'nama' => $dataset?->nama ?: Str::headline($pasangan[0]['kel']), 'baru' => $baru],
            'wilayah' => collect($pasangan)->map(fn ($p) => trim(($p['kec'] !== '' ? $p['kec'].' - ' : '').$p['kel']))->values(),
            'data_lama' => $ringkasan,
            'wilayah_lain' => $dataset ? $this->hitungWilayahLain($dataset, $pasangan) : 0,
            'bidang' => $jumlahBidang,
            'titik' => $jumlahTitik,
            'butuh_kantah' => ! $kantahId,
        ]);
    }

    /** Dipanggil saat user menutup popup tanpa menyimpan: bersihkan file sementara. */
    public function batal(Request $request): JsonResponse
    {
        $token = (string) $request->input('token');
        if (preg_match('/^[A-Za-z0-9]{40}$/', $token) === 1) {
            $data = Cache::get($this->kunciToken($token));
            if (! $data || (int) $data['user_id'] === (int) $request->user()->id) {
                $this->hapusFolder($this->folderToken($token));
                Cache::forget($this->kunciToken($token));
            }
        }

        return response()->json(['message' => 'ok']);
    }

    // ------------------------------------------------------------------------------------
    // Langkah 2 — simpan
    // ------------------------------------------------------------------------------------

    public function simpan(Request $request): JsonResponse
    {
        $validator = Validator::make($request->all(), [
            'token' => ['required', 'string', 'size:40', 'alpha_num'],
            'ganti' => ['nullable', 'boolean'],
            'kantah_id' => ['nullable', 'integer', 'exists:kantah,id'],
        ]);
        if ($validator->fails()) {
            return response()->json(['message' => 'Data tidak valid', 'errors' => $validator->errors()], 422);
        }

        $user = $request->user();
        $token = (string) $request->input('token');
        $sesi = Cache::get($this->kunciToken($token));
        $folder = $this->folderToken($token);

        if (! $sesi || (int) $sesi['user_id'] !== (int) $user->id || ! File::isDirectory($folder)) {
            return response()->json(['message' => 'Sesi pemeriksaan sudah kedaluwarsa. Tutup lalu buka lagi tombol Simpan Data Plugin.'], 410);
        }

        @set_time_limit(0);
        $batasMemori = (int) ini_get('memory_limit');
        if ($batasMemori > 0 && $batasMemori < 1024) {
            @ini_set('memory_limit', '1024M');
        }

        $kode = (string) $sesi['kode'];
        $jobId = (string) $sesi['job_id'];
        $kantahId = $sesi['kantah_id'] ?: $request->integer('kantah_id');
        if (! $kantahId) {
            return response()->json([
                'message' => 'Pilih kantah pemilik project baru.',
                'errors' => ['kantah_id' => ['Kantah wajib dipilih untuk project baru.']],
            ], 422);
        }

        // Data lama hanya boleh diganti bila user sudah mengiyakan (dicek ulang di server).
        $dataset = ShpDataset::where('kode', $kode)->first();
        $ringkasan = $this->ringkasan($dataset, $kode);
        $ganti = $request->boolean('ganti');
        if ($ringkasan['ada_data'] && ! $ganti) {
            return response()->json([
                'message' => 'Project ini sudah punya data. Konfirmasi penggantian diperlukan.',
                'butuh_konfirmasi' => true,
                'data_lama' => $ringkasan,
            ], 409);
        }

        // Satu penyimpanan per project pada satu waktu.
        $kunci = Cache::lock('paradigma-cleansing:'.$kode, 3600);
        if (! $kunci->get()) {
            return response()->json(['message' => 'Project ini sedang diproses oleh penyimpanan lain. Coba lagi sebentar.'], 409);
        }

        try {
            $zipBidang = $folder.DIRECTORY_SEPARATOR.self::LAYER_BIDANG.'.zip';
            if (! is_file($zipBidang)) {
                return response()->json(['message' => 'File sementara hasil job tidak ditemukan. Ulangi dari awal.'], 410);
            }
            $zipTitik = $sesi['ada_titik']
                ? $this->paradigma->unduhLayerShp($jobId, self::LAYER_TITIK, $user, $folder)
                : null;

            $hasil = DB::transaction(function () use ($kode, $sesi, $kantahId, $ganti, $user, $zipBidang, $zipTitik) {
                $dataset = $this->importer->temukanAtauBuatDataset($kode, $sesi['nama'], null, (int) $kantahId);
                if (! $dataset->kantah_id) {
                    $dataset->update(['kantah_id' => $kantahId]);
                }

                $dihapus = $ganti ? $this->hapusJalurChecker($dataset) : null;

                $uploadBidang = $this->importer->proses($dataset, $this->sebagaiUpload($zipBidang), $user->name, self::TIPE_DATA);
                $uploadTitik = $zipTitik
                    ? $this->importer->proses($dataset, $this->sebagaiUpload($zipTitik), $user->name, self::TIPE_DATA)
                    : null;

                return compact('dataset', 'dihapus', 'uploadBidang', 'uploadTitik');
            });
        } catch (ParadigmaHasilException $e) {
            return $this->galatLayanan($e);
        } catch (\Throwable $e) {
            return $this->galatImpor($e, $jobId, $kode);
        } finally {
            $kunci->release();
        }

        // Sukses: file sementara tidak dibutuhkan lagi. (Saat gagal, folder dibiarkan supaya user
        // bisa mencoba lagi tanpa mengunduh ulang; sisa lama dibersihkan oleh bersihkanSisaLama().)
        $this->hapusFolder($folder);
        Cache::forget($this->kunciToken($token));

        return response()->json([
            'message' => $ganti && $ringkasan['ada_data']
                ? 'Data lama dihapus dan diganti dengan hasil PARADIGM-A.'
                : 'Hasil PARADIGM-A berhasil disimpan sebagai Data Plugin (Data Sebelum Cleansing).',
            'dataset' => ['kode' => $hasil['dataset']->kode, 'nama' => $hasil['dataset']->nama],
            'dihapus' => $hasil['dihapus'],
            'bidang_masuk' => $hasil['uploadBidang']->jumlah_fitur,
            'anomali_bidang' => $hasil['uploadBidang']->jumlah_anomali,
            'titik_masuk' => $hasil['uploadTitik']?->jumlah_fitur ?? 0,
        ], 201);
    }

    // ------------------------------------------------------------------------------------
    // Pembantu
    // ------------------------------------------------------------------------------------

    private function kunciToken(string $token): string
    {
        return 'paradigma-cleansing:sesi:'.$token;
    }

    private function folderToken(string $token): string
    {
        return storage_path('app/tmp/cleansing-'.$token);
    }

    private function hapusFolder(string $folder): void
    {
        if (File::isDirectory($folder)) {
            File::deleteDirectory($folder);
        }
    }

    /** Hapus folder sementara yang tertinggal (popup ditutup paksa, dst.) lebih dari beberapa jam. */
    private function bersihkanSisaLama(): void
    {
        foreach (glob(storage_path('app/tmp/cleansing-*')) ?: [] as $folder) {
            if (is_dir($folder) && filemtime($folder) < now()->subMinutes(self::TTL_MENIT + 60)->getTimestamp()) {
                $this->hapusFolder($folder);
            }
        }
    }

    /**
     * Membaca pasangan KECAMATAN + KELURAHAN yang berbeda dari layer persil (zip shapefile).
     *
     * @return list<array{kec:string, kel:string}>
     */
    private function bacaWilayah(string $zipPath, string $folder): array
    {
        $ekstrak = $folder.DIRECTORY_SEPARATOR.'ekstrak';
        File::ensureDirectoryExists($ekstrak);

        $zip = new ZipArchive();
        if ($zip->open($zipPath) !== true) {
            throw new \RuntimeException('Berkas zip hasil tidak valid atau rusak.');
        }
        $zip->extractTo($ekstrak);
        $zip->close();

        $shp = glob($ekstrak.'/*.shp') ?: glob($ekstrak.'/**/*.shp');
        if (empty($shp)) {
            throw new \RuntimeException('File .shp tidak ditemukan di dalam hasil unduhan.');
        }

        $reader = new ShapefileReader($shp[0], [
            Shapefile::OPTION_SUPPRESS_Z => true,
            Shapefile::OPTION_POLYGON_CLOSED_RINGS_ACTION => Shapefile::ACTION_FORCE,
        ]);

        $pasangan = [];
        while ($record = $reader->fetchRecord()) {
            if ($record->isDeleted()) {
                continue;
            }
            $data = array_change_key_case($record->getDataArray(), CASE_UPPER);
            $kel = trim((string) ($data['KELURAHAN'] ?? ''));
            if ($kel === '') {
                continue;
            }
            $kec = trim((string) ($data['KECAMATAN'] ?? ''));
            $pasangan[mb_strtolower($kec).'|'.mb_strtolower($kel)] ??= ['kec' => $kec, 'kel' => $kel];
        }
        $reader = null;

        // Folder ekstraksi tidak dibutuhkan lagi; zip persil tetap disimpan untuk langkah simpan.
        $this->hapusFolder($ekstrak);

        return array_values($pasangan);
    }

    /**
     * Project (dataset) yang SUDAH memegang salah satu pasangan kecamatan+kelurahan di jalur
     * checker. Pencocokan memakai rumus yang sama dengan validasi importer.
     *
     * @param  list<array{kec:string, kel:string}>  $pasangan
     * @return list<array{id:int, kode:string, nama:string, bidang:int}>
     */
    private function pemegangWilayah(array $pasangan): array
    {
        $kunci = array_map(fn ($p) => mb_strtolower($p['kec']).'|'.mb_strtolower($p['kel']), $pasangan);
        $placeholder = implode(',', array_fill(0, count($kunci), '?'));
        $tabelFitur = (new ShpFeature())->getTable();
        $tabelDataset = (new ShpDataset())->getTable();

        return DB::table("{$tabelFitur} as f")
            ->join("{$tabelDataset} as d", 'd.id', '=', 'f.dataset_id')
            ->whereNotNull('f.kelurahan')
            ->whereRaw("LOWER(TRIM(COALESCE(f.kecamatan, ''))) || '|' || LOWER(TRIM(f.kelurahan)) IN ({$placeholder})", $kunci)
            ->groupBy('d.id', 'd.kode', 'd.nama')
            ->select('d.id', 'd.kode', 'd.nama', DB::raw('COUNT(*) as bidang'))
            ->get()
            ->map(fn ($r) => ['id' => (int) $r->id, 'kode' => $r->kode, 'nama' => $r->nama, 'bidang' => (int) $r->bidang])
            ->all();
    }

    /**
     * Jumlah wilayah (kecamatan+kelurahan) di project tujuan yang TIDAK ada pada hasil baru.
     * Wilayah-wilayah itu ikut terhapus saat data lama diganti, jadi user perlu diperingatkan.
     *
     * @param  list<array{kec:string, kel:string}>  $pasangan
     */
    private function hitungWilayahLain(ShpDataset $dataset, array $pasangan): int
    {
        $kunciBaru = array_map(fn ($p) => mb_strtolower($p['kec']).'|'.mb_strtolower($p['kel']), $pasangan);

        $ada = DB::table((new ShpFeature())->getTable())
            ->where('dataset_id', $dataset->id)
            ->whereNotNull('kelurahan')
            ->selectRaw("DISTINCT LOWER(TRIM(COALESCE(kecamatan, ''))) || '|' || LOWER(TRIM(kelurahan)) AS kunci")
            ->pluck('kunci')
            ->all();

        return count(array_diff($ada, $kunciBaru));
    }

    /** Kode project baru: dari nama kelurahan (bila satu), selain itu dari nama project PARADIGM-A. */
    private function kodeProjectBaru(array $pasangan, ?string $namaProyek): string
    {
        $kelurahan = collect($pasangan)->pluck('kel')->map(fn ($k) => mb_strtolower(trim($k)))->unique();
        $dasar = Str::slug($kelurahan->count() === 1 ? $kelurahan->first() : (string) ($namaProyek ?: ''), '_');
        if ($dasar === '') {
            $dasar = 'plugin';
        }

        // Jangan menimpa project lain yang sudah berisi data checker dari wilayah berbeda.
        $kode = $dasar;
        $urut = 2;
        while (($ada = ShpDataset::where('kode', $kode)->first()) && $this->ringkasan($ada, $kode)['ada_data']) {
            $kode = $dasar.'_'.$urut++;
        }

        return Str::limit($kode, 60, '');
    }

    /** Ringkasan data jalur checker milik satu project (null = project belum ada). */
    private function ringkasan(?ShpDataset $dataset, string $kode): array
    {
        if (! $dataset) {
            return [
                'kode' => $kode, 'ada_dataset' => false, 'ada_data' => false,
                'bidang' => 0, 'titik' => 0, 'vektor' => 0, 'terakhir_diunggah' => null,
            ];
        }

        $bidang = $dataset->features()->count();
        $titik = ShpTitik::where('dataset_id', $dataset->id)->where('tipe_data', self::TIPE_DATA)->count();
        $vektor = ShpVektor::where('dataset_id', $dataset->id)->where('tipe_data', self::TIPE_DATA)->count();
        $terakhir = $dataset->uploads()->where('tipe_data', self::TIPE_DATA)->first()?->diunggah_pada;

        return [
            'kode' => $dataset->kode,
            'nama' => $dataset->nama,
            'ada_dataset' => true,
            'ada_data' => ($bidang + $titik + $vektor) > 0,
            'bidang' => $bidang,
            'titik' => $titik,
            'vektor' => $vektor,
            'terakhir_diunggah' => $terakhir,
        ];
    }

    /**
     * Menghapus seluruh data jalur CHECKER sebuah project: bidang, titik, vektor, dan
     * riwayat upload. Jalur validator tidak disentuh, dan project-nya sendiri TIDAK
     * dihapus karena langsung diisi lagi. Harus dipanggil di dalam transaksi pemanggil.
     *
     * @return array{bidang:int, titik:int, vektor:int, upload:int}
     */
    private function hapusJalurChecker(ShpDataset $dataset): array
    {
        $bidang = $dataset->features()->delete();
        $titik = ShpTitik::where('dataset_id', $dataset->id)->where('tipe_data', self::TIPE_DATA)->delete();
        $vektor = ShpVektor::where('dataset_id', $dataset->id)->where('tipe_data', self::TIPE_DATA)->delete();

        $upload = 0;
        foreach ($dataset->uploads()->where('tipe_data', self::TIPE_DATA)->get() as $item) {
            if ($item->path_zip) {
                Storage::disk('local')->delete($item->path_zip);
            }
            $item->delete();
            $upload++;
        }

        return ['bidang' => $bidang, 'titik' => $titik, 'vektor' => $vektor, 'upload' => $upload];
    }

    /** Membungkus file zip lokal sebagai UploadedFile "uji" agar bisa masuk ke ShpImportService::proses(). */
    private function sebagaiUpload(string $path): UploadedFile
    {
        return new UploadedFile($path, basename($path), 'application/zip', null, true);
    }

    private function galatLayanan(ParadigmaHasilException $e): JsonResponse
    {
        $kode = $e->getCode();

        return response()->json(
            ['message' => $e->getMessage()],
            ($kode >= 400 && $kode < 600) ? $kode : 502,
        );
    }

    private function galatImpor(\Throwable $e, string $jobId, string $kode): JsonResponse
    {
        Log::warning('Data Plugin PARADIGM-A gagal', ['job_id' => $jobId, 'dataset' => $kode, 'error' => $e->getMessage()]);

        return response()->json([
            'message' => 'Gagal menyimpan Data Plugin: '.$e->getMessage().' Data lama (bila ada) tidak berubah.',
        ], 422);
    }
}

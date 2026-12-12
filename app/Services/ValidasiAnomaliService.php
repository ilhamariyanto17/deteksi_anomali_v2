<?php

namespace App\Services;

use GuzzleHttp\Client;
use GuzzleHttp\Exception\GuzzleException;
use GuzzleHttp\Exception\RequestException;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;

/**
 * ValidasiAnomaliService
 * -----------------------
 * Jembatan antara Laravel dan layanan Python (FastAPI) PARADIGM-A (paradigma-api).
 * Seluruh pekerjaan berat validasi (spatial join, confusion matrix, stratified sampling,
 * Wilson CI) dikerjakan di paradigma-api pada prefix /api/v1/validasi/*; Laravel hanya
 * mengatur upload, menyimpan hasil ke DB, dan mengekspos ke frontend.
 *
 * SATU layanan Python untuk semua: service ini memakai konfigurasi yang SAMA dengan
 * ParadigmaProxyController (config/services.php -> 'paradigma': base_url, service_key,
 * timeout) dan autentikasi yang sama (header X-Service-Key). Microservice lama
 * `python_service` (port 8010) sudah tidak dipakai.
 */
class ValidasiAnomaliService
{
    private const PREFIX = '/api/v1/validasi';

    protected Client $client;

    public function __construct()
    {
        $this->client = new Client([
            'base_uri' => rtrim((string) config('services.paradigma.base_url'), '/'),
            // Sensus penuh pada wilayah besar bisa memakan waktu.
            'timeout' => (float) config('services.paradigma.timeout', 600),
            'connect_timeout' => (float) config('services.paradigma.connect_timeout', 5),
        ]);
    }

    /** Header autentikasi layanan + identitas user app (bila ada) untuk paradigma-api. */
    protected function headers(): array
    {
        $kunci = (string) config('services.paradigma.service_key');
        if ($kunci === '' || (string) config('services.paradigma.base_url') === '') {
            throw new \RuntimeException('PARADIGMA_SERVICE_URL / PARADIGMA_SERVICE_KEY belum diatur di server.');
        }

        $headers = [
            'X-Service-Key' => $kunci,
            'X-Request-Id' => (string) Str::uuid(),
            'Accept' => 'application/json',
        ];

        $user = auth()->user();
        if ($user) {
            $headers['X-Paradigma-User-Id'] = (string) $user->id;
            $headers['X-Paradigma-User-Name'] = rawurlencode((string) $user->name);
            $tipe = $user->isAdmin() ? 'admin' : (string) ($user->type ?? '');
            if ($tipe !== '') {
                $headers['X-Paradigma-User-Type'] = $tipe;
            }
        }

        return $headers;
    }

    /** Kirim request ke paradigma-api; semua kegagalan jadi RuntimeException dengan pesan jelas. */
    protected function kirim(string $metode, string $path, array $opsi, string $konteks): \Psr\Http\Message\ResponseInterface
    {
        $opsi['headers'] = array_merge($opsi['headers'] ?? [], $this->headers());

        try {
            return $this->client->request($metode, self::PREFIX . $path, $opsi);
        } catch (RequestException $e) {
            $body = $e->hasResponse() ? $e->getResponse()->getBody()->getContents() : $e->getMessage();
            $status = $e->hasResponse() ? $e->getResponse()->getStatusCode() : null;

            if ($status === 401) {
                Log::error('PARADIGMA validasi: kunci layanan ditolak (periksa PARADIGMA_SERVICE_KEY di kedua sisi).');
                throw new \RuntimeException("Layanan PARADIGM-A menolak koneksi dari server ({$konteks}). Hubungi administrator.");
            }

            throw new \RuntimeException("Gagal memanggil paradigma-api ({$konteks}): " . $this->pesanDariBody($body));
        } catch (GuzzleException $e) {
            throw new \RuntimeException("Gagal menghubungi paradigma-api ({$konteks}): {$e->getMessage()}");
        }
    }

    /** FastAPI mengirim error sebagai {"detail": "..."}; ambil teksnya bila ada. */
    protected function pesanDariBody(string $body): string
    {
        $json = json_decode($body, true);
        if (is_array($json) && isset($json['detail'])) {
            return is_string($json['detail']) ? $json['detail'] : json_encode($json['detail']);
        }

        return $body;
    }

    protected function json($respons): array
    {
        return json_decode($respons->getBody()->getContents(), true) ?? [];
    }

    /** Berkas upload -> bagian multipart Guzzle. */
    protected function bagianBerkas(string $nama, UploadedFile $berkas): array
    {
        return [
            'name' => $nama,
            'contents' => fopen($berkas->getRealPath(), 'r'),
            'filename' => $berkas->getClientOriginalName(),
        ];
    }

    /**
     * Cek kesehatan paradigma-api (endpoint publik /api/v1/health, tanpa kunci).
     */
    public function isHealthy(): bool
    {
        try {
            $res = $this->client->get('/api/v1/health', ['timeout' => 5]);

            return $res->getStatusCode() === 200;
        } catch (GuzzleException $e) {
            Log::warning('paradigma-api tidak sehat: ' . $e->getMessage());

            return false;
        }
    }

    /**
     * Pratinjau struktur shapefile sebelum user menekan "Jalankan Analisis".
     * Dipakai utk validasi cepat: cek kolom NIB, field jenis anomali, kecocokan CRS.
     */
    public function inspectShapefiles(UploadedFile $pluginFile, UploadedFile $manualFile): array
    {
        $respons = $this->kirim('POST', '/inspect', [
            'multipart' => [
                $this->bagianBerkas('plugin_file', $pluginFile),
                $this->bagianBerkas('manual_file', $manualFile),
            ],
        ], 'inspect shapefile');

        return $this->json($respons);
    }

    /**
     * Jalankan analisis Opsi A (Shapefile to Shapefile).
     *
     * @param string $mode 'full' | 'sampling'
     * @param array $options confidence_level, margin_of_error, min_per_stratum, key_field, null_placeholder
     */
    public function analyzeShapefile(
        UploadedFile $pluginFile,
        UploadedFile $manualFile,
        string $mode,
        array $options = []
    ): array {
        $formFields = array_merge([
            'mode' => $mode,
            'key_field' => 'NIB',
            'null_placeholder' => '-',
            'confidence_level' => 0.95,
            'margin_of_error' => 0.05,
            'min_per_stratum' => 30,
        ], $options);

        $multipart = [
            $this->bagianBerkas('plugin_file', $pluginFile),
            $this->bagianBerkas('manual_file', $manualFile),
        ];
        foreach ($formFields as $key => $value) {
            $multipart[] = ['name' => $key, 'contents' => (string) $value];
        }

        @set_time_limit((int) config('services.paradigma.timeout', 600) + 30);

        return $this->json($this->kirim('POST', '/shapefile', ['multipart' => $multipart], 'analisis shapefile'));
    }

    /**
     * Ambil isi CSV detail perbandingan yang dibuat paradigma-api (hasil analyzeShapefile:
     * `detail_csv_id`). Tidak lagi membaca filesystem server Python, jadi kedua layanan
     * boleh berada di mesin berbeda. Mengembalikan null bila gagal diambil (CSV hanya
     * pelengkap; analisis tetap dianggap berhasil).
     */
    public function ambilDetailCsv(string $detailCsvId): ?string
    {
        try {
            $isi = (string) $this->kirim('GET', '/detail/' . rawurlencode($detailCsvId), [], 'unduh CSV detail')
                ->getBody()->getContents();
        } catch (\Throwable $e) {
            Log::warning('Gagal mengambil CSV detail validasi: ' . $e->getMessage());

            return null;
        }

        // Bersihkan salinan di paradigma-api; gagal bersih-bersih tidak boleh mengganggu hasil.
        try {
            $this->kirim('DELETE', '/detail/' . rawurlencode($detailCsvId), [], 'hapus CSV detail');
        } catch (\Throwable $e) {
            Log::notice('Gagal menghapus CSV detail di paradigma-api: ' . $e->getMessage());
        }

        return $isi;
    }

    /**
     * Hitung confusion matrix + metrik (accuracy/precision/recall/F1/Cohen's Kappa/MCC)
     * untuk menu "Validator" (perbandingan Project A/checker vs Project B/validator dari
     * database — lihat ValidatorController::analitik()).
     *
     * SENGAJA TIDAK ADA fallback perhitungan lokal: kalau paradigma-api tidak dapat
     * dihubungi, method ini melempar exception dan ValidatorController mengembalikan 503.
     *
     * @param array $ringkasan {tumpang_tindih, unik_a, unik_b, sehat_keduanya, terlewat_plugin}
     * @param array $baris daftar baris {jenis_anomali_a: string[], jenis_anomali_b: string[]}
     * @param array $jenisMeta daftar {kode, label} 7 jenis anomali
     */
    public function hitungAnalitikValidator(array $ringkasan, array $baris, array $jenisMeta): array
    {
        $respons = $this->kirim('POST', '/validator-confusion', [
            'json' => [
                'ringkasan' => $ringkasan,
                'baris' => $baris,
                'jenis_meta' => array_map(
                    fn ($j) => ['kode' => $j['kode'], 'label' => $j['label']],
                    $jenisMeta
                ),
            ],
        ], 'confusion matrix');

        return $this->json($respons);
    }

    /**
     * Jalankan analisis Opsi B (Hasil Survei Lapangan).
     *
     * @param UploadedFile $surveyFile CSV: sample_point_id, jenis_anomali_diklaim, status_lapangan
     */
    public function analyzeLapangan(UploadedFile $surveyFile, float $confidenceLevel = 0.95): array
    {
        $respons = $this->kirim('POST', '/lapangan', [
            'multipart' => [
                $this->bagianBerkas('survey_file', $surveyFile),
                ['name' => 'confidence_level', 'contents' => (string) $confidenceLevel],
            ],
        ], 'analisis lapangan');

        return $this->json($respons);
    }
}

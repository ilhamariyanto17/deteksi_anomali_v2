<?php

namespace App\Services;

use App\Models\User;
use App\Support\ParadigmaAkses;
use GuzzleHttp\Client;
use GuzzleHttp\Exception\ConnectException;
use GuzzleHttp\Exception\GuzzleException;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Str;

/**
 * ParadigmaHasilService
 * ---------------------
 * Mengambil HASIL job PARADIGM-A (metadata job, daftar layer, dan layer sebagai
 * shapefile-zip) langsung dari paradigma-api, server ke server. Dipakai fitur
 * "Simpan sebagai Data Cleansing" supaya browser tidak perlu mengunduh lalu
 * mengunggah ulang file hasil.
 *
 * Autentikasi sama dengan ParadigmaProxyController: X-Service-Key + header
 * identitas user (ParadigmaAkses::headerIdentitas).
 */
class ParadigmaHasilService
{
    private Client $client;

    public function __construct()
    {
        $this->client = new Client([
            'base_uri' => rtrim((string) config('services.paradigma.base_url'), '/'),
            'timeout' => (float) config('services.paradigma.timeout', 600),
            'connect_timeout' => (float) config('services.paradigma.connect_timeout', 5),
            'http_errors' => false,
        ]);
    }

    /** @return array<string, string> */
    private function headers(User $user): array
    {
        $kunci = (string) config('services.paradigma.service_key');
        if ($kunci === '' || (string) config('services.paradigma.base_url') === '') {
            throw new ParadigmaHasilException('PARADIGMA_SERVICE_URL / PARADIGMA_SERVICE_KEY belum diatur di server.');
        }

        return array_merge(ParadigmaAkses::headerIdentitas($user), [
            'X-Service-Key' => $kunci,
            'X-Request-Id' => (string) Str::uuid(),
            'Accept' => 'application/json',
            'Accept-Encoding' => 'identity',
        ]);
    }

    /**
     * @param  array<string, mixed>  $opsi
     */
    private function kirim(string $path, User $user, array $opsi = [])
    {
        try {
            $respons = $this->client->get($path, array_merge(['headers' => $this->headers($user)], $opsi));
        } catch (ConnectException $e) {
            throw new ParadigmaHasilException('Layanan PARADIGM-A tidak dapat dihubungi.', 503, $e);
        } catch (GuzzleException $e) {
            throw new ParadigmaHasilException('Permintaan ke layanan PARADIGM-A gagal: '.$e->getMessage(), 502, $e);
        }

        if ($respons->getStatusCode() >= 400) {
            $badan = json_decode((string) $respons->getBody(), true);
            $detail = is_array($badan) && is_string($badan['detail'] ?? null) ? $badan['detail'] : 'HTTP '.$respons->getStatusCode();
            throw new ParadigmaHasilException('PARADIGM-A: '.$detail, $respons->getStatusCode());
        }

        return $respons;
    }

    /** @return array<string, mixed> */
    private function json(string $path, User $user): array
    {
        $data = json_decode((string) $this->kirim($path, $user)->getBody(), true);

        return is_array($data) ? $data : [];
    }

    /** @return array<string, mixed> */
    public function ambilJob(string $jobId, User $user): array
    {
        return $this->json('/api/v1/jobs/'.rawurlencode($jobId), $user);
    }

    /** @return array<string, mixed> */
    public function ambilProyek(string $projectId, User $user): array
    {
        return $this->json('/api/v1/projects/'.rawurlencode($projectId), $user);
    }

    /**
     * Daftar layer hasil job: [{name, feature_count, geometry_type, extent}, ...]
     *
     * @return list<array<string, mixed>>
     */
    public function daftarLayer(string $jobId, User $user): array
    {
        $data = $this->json('/api/v1/jobs/'.rawurlencode($jobId).'/layers', $user);

        return array_values(array_filter($data, 'is_array'));
    }

    /**
     * Mengunduh SATU layer hasil sebagai shapefile-zip ke $folder (disk lokal sementara)
     * dan mengembalikan path file-nya. File tidak disimpan permanen; pemanggil wajib
     * menghapus $folder setelah selesai.
     */
    public function unduhLayerShp(string $jobId, string $layer, User $user, string $folder): string
    {
        File::ensureDirectoryExists($folder);
        $tujuan = rtrim($folder, '/\\').DIRECTORY_SEPARATOR.Str::slug($layer, '_').'.zip';

        $this->kirim('/api/v1/jobs/'.rawurlencode($jobId).'/export', $user, [
            'query' => ['format' => 'shp', 'layer' => $layer],
            'headers' => array_merge($this->headers($user), ['Accept' => '*/*']),
            'sink' => $tujuan,
        ]);

        if (! is_file($tujuan) || filesize($tujuan) === 0) {
            throw new ParadigmaHasilException("Layer '{$layer}' kosong atau gagal diunduh dari PARADIGM-A.");
        }

        return $tujuan;
    }
}

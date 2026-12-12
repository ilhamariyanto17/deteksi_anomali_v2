<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Kantah;
use App\Support\ParadigmaAkses;
use GuzzleHttp\Client;
use GuzzleHttp\Exception\ConnectException;
use GuzzleHttp\Exception\GuzzleException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * ParadigmaProxyController
 * ------------------------
 * Penghubung antara UI app dan layanan PARADIGM-A (FastAPI + worker QGIS).
 *
 *   Browser --/api/paradigma/{path}--> Laravel --/api/v1/{path}--> FastAPI
 *
 * Laravel yang memeriksa siapa yang boleh mengakses (middleware user.type:operator,
 * dipasang di routes/api.php), lalu meneruskan permintaan apa adanya ke FastAPI dengan:
 *   - X-Service-Key               : rahasia bersama (config services.paradigma.service_key)
 *   - X-Paradigma-User-*          : identitas user app (lihat ParadigmaAkses::headerIdentitas)
 *   - X-Paradigma-Kantah-Scope    : cakupan data kantah ('*' = semua)
 *
 * Header Authorization milik app (token Sanctum) TIDAK diteruskan. Browser tidak pernah
 * berbicara langsung dengan FastAPI, dan FastAPI tidak punya akun pengguna sendiri.
 *
 * Hanya sumber daya di SUMBER_DIIZINKAN yang bisa dijangkau. Endpoint auth & users milik
 * FastAPI sengaja tidak diteruskan karena pengguna dikelola di app.
 */
class ParadigmaProxyController extends Controller
{
    /** Segmen pertama path (setelah /api/v1/) yang boleh diteruskan. */
    private const SUMBER_DIIZINKAN = ['health', 'projects', 'datasets', 'jobs', 'config'];

    /** Header respons FastAPI yang diteruskan ke browser. */
    private const HEADER_RESPONS = [
        'content-type', 'content-disposition', 'content-length', 'cache-control', 'etag', 'last-modified',
    ];

    /**
     * Daftar kantah untuk pilihan "Kantah" pada project PARADIGM-A.
     * Endpoint /api/admin/kantah khusus admin, sedangkan operator juga perlu memilih kantah.
     * Hanya id, kode, dan nama yang dikirim.
     */
    public function daftarKantah(): JsonResponse
    {
        return response()->json([
            'data' => Kantah::query()->orderBy('nama')->get(['id', 'kode', 'nama']),
        ]);
    }

    public function teruskan(Request $request, string $path): JsonResponse|StreamedResponse
    {
        $baseUrl = rtrim((string) config('services.paradigma.base_url'), '/');
        $kunci = (string) config('services.paradigma.service_key');

        if ($baseUrl === '' || $kunci === '') {
            Log::error('PARADIGM-A: PARADIGMA_SERVICE_URL / PARADIGMA_SERVICE_KEY belum diatur.');

            return response()->json(['message' => 'Layanan PARADIGM-A belum dikonfigurasi di server.'], 503);
        }

        $segmen = $this->segmenAman($path);
        if ($segmen === null) {
            return response()->json(['message' => 'Alamat tidak ditemukan.'], 404);
        }

        $idPermintaan = (string) Str::uuid();
        $user = $request->user();
        $metode = $request->getMethod();

        $headers = array_merge(ParadigmaAkses::headerIdentitas($user), [
            'X-Service-Key' => $kunci,
            'X-Request-Id' => $idPermintaan,
            'Accept' => $request->header('Accept', '*/*'),
            // Tanpa kompresi, supaya Content-Length dari FastAPI pasti sesuai isi yang kita alirkan.
            'Accept-Encoding' => 'identity',
        ]);

        $opsi = [
            'headers' => $headers,
            'http_errors' => false,
            'stream' => true,
            'allow_redirects' => false,
            'timeout' => (float) config('services.paradigma.timeout', 600),
            'connect_timeout' => (float) config('services.paradigma.connect_timeout', 5),
        ];

        // Query string diteruskan mentah: parameter berulang (selected_checks=a&selected_checks=b)
        // harus tetap berulang, bukan diubah menjadi selected_checks[0]=...
        $queryMentah = (string) $request->server->get('QUERY_STRING', '');
        if ($queryMentah !== '') {
            $opsi['query'] = $queryMentah;
        }

        if (in_array($metode, ['POST', 'PUT', 'PATCH'], true)) {
            $tipeKonten = (string) $request->header('Content-Type', '');

            if (str_starts_with(strtolower($tipeKonten), 'multipart/form-data')) {
                // Guzzle menyusun boundary sendiri; jangan teruskan Content-Type asli.
                $opsi['multipart'] = $this->bagianMultipart($request);
            } else {
                $opsi['body'] = $request->getContent();
                if ($tipeKonten !== '') {
                    $opsi['headers']['Content-Type'] = $tipeKonten;
                }
            }
        }

        // Unggah/ekspor besar bisa melewati batas waktu skrip PHP bawaan.
        @set_time_limit((int) config('services.paradigma.timeout', 600) + 30);

        $url = $baseUrl . '/api/v1/' . implode('/', array_map('rawurlencode', $segmen));

        try {
            $respons = (new Client())->request($metode, $url, $opsi);
        } catch (ConnectException $e) {
            $sebabWaktu = stripos($e->getMessage(), 'timed out') !== false;
            Log::warning('PARADIGM-A: gagal terhubung', [
                'request_id' => $idPermintaan, 'path' => $path, 'user_id' => $user->id, 'error' => $e->getMessage(),
            ]);

            return response()->json([
                'message' => $sebabWaktu
                    ? 'Layanan PARADIGM-A tidak merespons tepat waktu.'
                    : 'Layanan PARADIGM-A tidak dapat dihubungi. Pastikan layanan FastAPI berjalan.',
            ], $sebabWaktu ? 504 : 503);
        } catch (GuzzleException $e) {
            Log::warning('PARADIGM-A: permintaan gagal', [
                'request_id' => $idPermintaan, 'path' => $path, 'user_id' => $user->id, 'error' => $e->getMessage(),
            ]);

            return response()->json(['message' => 'Permintaan ke layanan PARADIGM-A gagal.'], 502);
        }

        $status = $respons->getStatusCode();

        // 401 dari FastAPI berarti KUNCI LAYANAN ditolak (masalah konfigurasi), bukan sesi user
        // yang habis. Jangan diteruskan sebagai 401, karena frontend bisa menganggapnya sebagai
        // logout. Ubah menjadi 502 dan catat di log.
        if ($status === 401) {
            Log::error('PARADIGM-A: kunci layanan ditolak FastAPI (periksa PARADIGMA_SERVICE_KEY di kedua sisi).', [
                'request_id' => $idPermintaan, 'path' => $path,
            ]);

            return response()->json([
                'message' => 'Layanan PARADIGM-A menolak koneksi dari server. Hubungi administrator.',
            ], 502);
        }

        $headerKeluar = ['X-Request-Id' => $idPermintaan];
        foreach (self::HEADER_RESPONS as $nama) {
            if ($respons->hasHeader($nama)) {
                $headerKeluar[$nama] = $respons->getHeaderLine($nama);
            }
        }

        $isi = $respons->getBody();

        return response()->stream(function () use ($isi) {
            while (! $isi->eof()) {
                echo $isi->read(8192);
                if (ob_get_level() > 0) {
                    @ob_flush();
                }
                flush();
            }
            $isi->close();
        }, $status, $headerKeluar);
    }

    /**
     * Pecah path menjadi segmen dan tolak yang berbahaya: segmen kosong, '.', '..',
     * backslash, karakter kontrol, atau sumber daya di luar SUMBER_DIIZINKAN.
     *
     * @return string[]|null  null bila path tidak boleh diteruskan.
     */
    private function segmenAman(string $path): ?array
    {
        $segmen = explode('/', trim($path, '/'));

        foreach ($segmen as $s) {
            if ($s === '' || $s === '.' || $s === '..' || preg_match('/[\\\\\x00-\x1F\x7F%]/', $s)) {
                return null;
            }
        }

        return in_array($segmen[0], self::SUMBER_DIIZINKAN, true) ? $segmen : null;
    }

    /**
     * Susun ulang body multipart (field + file) dari permintaan masuk.
     *
     * @return array<int, array<string, mixed>>
     */
    private function bagianMultipart(Request $request): array
    {
        $bagian = [];

        foreach ($this->ratakan($request->post()) as [$nama, $nilai]) {
            if ($nilai === null) {
                continue;
            }
            $bagian[] = ['name' => $nama, 'contents' => is_bool($nilai) ? ($nilai ? 'true' : 'false') : (string) $nilai];
        }

        foreach ($this->ratakan($request->allFiles()) as [$nama, $berkas]) {
            if (! $berkas instanceof UploadedFile || ! $berkas->isValid()) {
                continue;
            }
            $bagian[] = [
                'name' => $nama,
                'contents' => fopen($berkas->getRealPath(), 'r'),
                'filename' => $berkas->getClientOriginalName(),
                'headers' => ['Content-Type' => $berkas->getClientMimeType() ?: 'application/octet-stream'],
            ];
        }

        return $bagian;
    }

    /**
     * Ratakan array bersarang menjadi pasangan [nama, nilai]. Daftar (list) memakai nama
     * induk berulang (gaya FastAPI: files=a&files=b); array asosiatif memakai nama[kunci].
     *
     * @return array<int, array{0: string, 1: mixed}>
     */
    private function ratakan(array $data, ?string $nama = null): array
    {
        $hasil = [];
        $daftar = array_is_list($data);

        foreach ($data as $kunci => $nilai) {
            $namaIni = $nama === null ? (string) $kunci : ($daftar ? $nama : $nama . '[' . $kunci . ']');

            if (is_array($nilai)) {
                array_push($hasil, ...$this->ratakan($nilai, $namaIni));
            } else {
                $hasil[] = [$namaIni, $nilai];
            }
        }

        return $hasil;
    }
}

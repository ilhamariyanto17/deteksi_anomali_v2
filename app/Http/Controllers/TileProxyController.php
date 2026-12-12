<?php

namespace App\Http\Controllers;

use Illuminate\Http\Response;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Http;

/**
 * Proxy tile peta dasar (OSM / Esri / OpenTopoMap).
 *
 * Browser pengguna hanya memanggil server ini (/tiles/{provider}/{z}/{x}/{y}),
 * lalu SERVER yang mengambil tile dari internet dan menyimpannya di
 * storage/app/tiles. Dengan begitu peta tetap tampil walau DNS/jaringan di
 * komputer pengguna memblokir domain luar (error "more-private address space").
 */
class TileProxyController extends Controller
{
    /** {z} {x} {y} diisi apa adanya; Esri memakai urutan z/y/x. */
    private const PROVIDERS = [
        'osm'  => ['url' => 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', 'maxZoom' => 19],
        'esri' => ['url' => 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', 'maxZoom' => 19],
        'topo' => ['url' => 'https://a.tile.opentopomap.org/{z}/{x}/{y}.png', 'maxZoom' => 17],
    ];

    /** Lama tile di cache disk (detik): 30 hari. */
    private const TTL = 60 * 60 * 24 * 30;

    public function show(string $provider, int $z, int $x, int $y): Response
    {
        $cfg = self::PROVIDERS[$provider] ?? null;
        if (! $cfg || $z < 0 || $z > $cfg['maxZoom'] || $x < 0 || $y < 0) {
            return $this->kosong(404);
        }

        $path = storage_path("app/tiles/{$provider}/{$z}/{$x}/{$y}.tile");

        // 1) Cache disk
        if (is_file($path) && (time() - filemtime($path)) < self::TTL) {
            return $this->kirim(file_get_contents($path));
        }

        // 2) Ambil dari sumber asli
        $url = str_replace(['{z}', '{x}', '{y}'], [$z, $x, $y], $cfg['url']);
        try {
            $res = Http::withHeaders([
                    'User-Agent' => 'BPN-GeoDashboard/1.0 (tile proxy; ATR/BPN)',
                    'Referer'    => config('app.url'),
                ])
                ->timeout(10)
                ->get($url);
        } catch (\Throwable $e) {
            report($e);
            return $this->kosong(502);
        }

        $body = $res->body();
        $tipe = (string) $res->header('Content-Type');
        if (! $res->successful() || $body === '' || ! str_starts_with($tipe, 'image/')) {
            return $this->kosong($res->status() === 404 ? 404 : 502);
        }

        // 3) Simpan ke cache (gagal tulis tidak menggagalkan respons)
        try {
            File::ensureDirectoryExists(dirname($path));
            file_put_contents($path, $body, LOCK_EX);
        } catch (\Throwable $e) {
            report($e);
        }

        return $this->kirim($body, $tipe);
    }

    private function kirim(string $body, string $tipe = 'image/png'): Response
    {
        return response($body, 200, [
            'Content-Type'  => $tipe,
            'Cache-Control' => 'public, max-age=604800',
        ]);
    }

    /** Respons gagal singkat & tidak di-cache browser lama. */
    private function kosong(int $status): Response
    {
        return response('', $status, ['Cache-Control' => 'public, max-age=60']);
    }
}

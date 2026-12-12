<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Str;

/**
 * Layer ortofoto per desa untuk peta Penilaian Kantah.
 *
 *  GET /api/ortofoto
 *
 * Hanya mengirim konfigurasi (config/geoserver.php -> 'ortofoto'): alamat WMS GeoServer dan daftar layer.
 * Frontend memilih layer yang cocok dengan desa klaim (kunci = nama desa dinormalkan, lihat kunciDesa()),
 * lalu menampilkannya sebagai WMS langsung dari GeoServer.
 */
class OrtofotoController extends Controller
{
    public function index(): JsonResponse
    {
        $cfg = config('geoserver.ortofoto');
        $base = rtrim((string) $cfg['base_url'], '/');
        if ($base !== '' && ! preg_match('#^https?://#i', $base)) {
            $base = 'http://'.$base;
        }
        $ws = (string) $cfg['workspace'];
        $akhiran = (string) $cfg['suffix'];

        $layers = collect($cfg['layers'])->map(function (string $nama) use ($ws, $akhiran) {
            $kunci = $akhiran !== '' && Str::endsWith(strtoupper($nama), strtoupper($akhiran))
                ? substr($nama, 0, -strlen($akhiran))
                : $nama;
            // Pola nama layer Bekasi: "Desa_Kertasari", "DesaSukasejati_KecCikarangSelatan" -> nama desanya saja.
            $kunci = preg_replace(['/^(?:Desa_|Desa(?=[A-Z]))/', '/_Kec(?=[A-Z_]).*$/'], '', $kunci);

            return [
                'kunci' => self::kunciDesa($kunci),
                'nama' => Str::title(strtolower(str_replace('_', ' ', $kunci))),
                'layer' => $ws.':'.$nama,
            ];
        })->values();

        return response()->json([
            'base_url' => $base,
            'wms_url' => $base.'/'.$ws.'/wms',
            'workspace' => $ws,
            'format' => (string) ($cfg['format'] ?? 'image/vnd.jpeg-png'),
            'layers' => $layers,
        ]);
    }

    /** "Desa Rancaekek Wetan" / "RANCAEKEK  WETAN" -> "RANCAEKEK_WETAN" (sama dengan kunciDesa() di frontend). */
    public static function kunciDesa(string $nama): string
    {
        $k = strtoupper(Str::ascii(trim($nama)));
        $k = preg_replace('/^(DESA|KELURAHAN|KEL\.?|DS\.?)\s+/', '', $k);

        return trim((string) preg_replace('/[^A-Z0-9]+/', '_', $k), '_');
    }
}

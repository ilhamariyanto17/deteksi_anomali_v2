<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\Penilaian\EksporService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Validation\Rule;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

/**
 * GET /api/ekspor?metode=kantah|lapangan&format=csv|gpkg[&batch=ID]   — validator dan admin saja.
 * Tanpa ?batch memakai batch aktif (atau batch terbaru bila tidak ada yang aktif).
 */
class EksporController extends Controller
{
    public function index(Request $request, EksporService $svc): Response|BinaryFileResponse|JsonResponse
    {
        $d = $request->validate([
            'metode' => ['sometimes', Rule::in(['kantah', 'lapangan'])],
            'format' => ['sometimes', Rule::in(['csv', 'gpkg'])],
            'batch' => ['sometimes', 'nullable', 'string', 'max:30'],
        ]);
        $metode = $d['metode'] ?? 'kantah';
        $format = $d['format'] ?? 'csv';

        $batch = $svc->batch($metode, $d['batch'] ?? null, $request->user());
        if (! $batch) {
            return response()->json(['message' => 'Belum ada batch '.($metode === 'kantah' ? 'penilaian Kantah' : 'survei lapangan').' untuk diekspor.'], 404);
        }

        // Non-admin hanya mengekspor data Kantah-nya sendiri; admin mengekspor seluruh batch.
        $u = $request->user();
        $kid = $u->isAdmin() ? null : (int) ($u->kantah_id ?? -1);
        $paket = $metode === 'kantah' ? $svc->kantah($batch, $kid) : $svc->lapangan($batch, $kid);
        $dasar = ($metode === 'kantah' ? 'penilaian_kantah_' : 'survei_lapangan_').preg_replace('/[^A-Za-z0-9_-]/', '', $batch->id);

        if ($format === 'csv') {
            return response($svc->csv($paket), 200, [
                'Content-Type' => 'text/csv; charset=UTF-8',
                'Content-Disposition' => 'attachment; filename="'.$dasar.'.csv"',
                'X-Jumlah-Baris' => (string) count($paket['baris']),
            ]);
        }

        $path = $svc->gpkg($paket, $metode === 'kantah' ? 'penilaian_kantah' : 'survei_lapangan', 'Ekspor batch '.$batch->id);

        return response()->download($path, $dasar.'.gpkg', ['Content-Type' => 'application/geopackage+sqlite3'])->deleteFileAfterSend(true);
    }
}

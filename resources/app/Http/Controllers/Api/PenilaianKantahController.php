<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\Penilaian\DetailKlaimService;
use App\Services\Penilaian\PenilaianKantahService;
use App\Support\JenisPenilaian;
use App\Support\Penilaian\PenilaianGagal;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/**
 * Penilaian Ahli Kantah (Bagian A spesifikasi). Semua aturan buta ada di
 * PenilaianKantahService; controller ini hanya validasi, panggil, dan terjemahkan
 * PenilaianGagal ke kode HTTP.
 *
 *  GET  /api/penilaian/antrian            penilai (milik sendiri), validator, admin; saringan jenis, tingkat, desa, status, keputusan, penilai
 *  GET  /api/penilaian/antrian/berikutnya klaim berikutnya menurut saringan yang sama (+ `kecuali`)
 *  GET  /api/penilaian/antrian/progres    idem (hanya jumlah)
 *  GET  /api/penilaian/klaim/{kode}       pemilik, validator, admin
 *  POST /api/penilaian/klaim/{kode}/mulai | batal | nilai    hanya penilai pemilik
 *  GET  /api/penilaian/rekap              validator, admin; saringan jenis, tingkat, desa, status, keputusan, penilai
 */
class PenilaianKantahController extends Controller
{
    public function __construct(
        private PenilaianKantahService $service,
        private DetailKlaimService $detail,
    ) {}

    private const SARINGAN_ANTRIAN = ['jenis', 'tingkat', 'desa', 'status', 'keputusan', 'penilai', 'kantah'];

    public function antrian(Request $request): JsonResponse
    {
        return response()->json($this->service->antrian($request->user(), $request->only(self::SARINGAN_ANTRIAN)));
    }

    public function berikutnya(Request $request): JsonResponse
    {
        return response()->json($this->service->berikutnya($request->user(), $request->only([...self::SARINGAN_ANTRIAN, 'kecuali'])));
    }

    public function progres(Request $request): JsonResponse
    {
        return response()->json($this->service->progres($request->user(), $request->query('kantah')));
    }

    public function show(Request $request, string $kode): JsonResponse
    {
        return $this->jalankan(function () use ($request, $kode) {
            $p = $this->service->ambil($request->user(), $kode, false);

            return $this->detail->detail($p)
                + $this->service->jejak($request->user(), $p)
                + ['milik_sendiri' => (int) $p->penilai_id === (int) $request->user()->id];
        });
    }

    public function mulai(Request $request, string $kode): JsonResponse
    {
        return $this->jalankan(fn () => $this->service->mulai($request->user(), $kode));
    }

    public function batal(Request $request, string $kode): JsonResponse
    {
        return $this->jalankan(fn () => $this->service->batal($request->user(), $kode));
    }

    public function nilai(Request $request, string $kode): JsonResponse
    {
        $data = $request->validate([
            'keputusan' => ['required', Rule::in(JenisPenilaian::KEPUTUSAN_KANTAH)],
            'penyebab' => ['nullable', Rule::in(JenisPenilaian::PENYEBAB)],
            'keyakinan' => ['required', 'integer', 'between:1,3'],
            'komentar' => ['nullable', 'string', 'max:2000'],
            'durasi_detik' => ['nullable', 'integer', 'between:0,86400'],
            'dimulai_pada' => ['nullable', 'date'],
        ]);

        return $this->jalankan(fn () => $this->service->nilai($request->user(), $kode, $data));
    }

    public function rekap(Request $request): JsonResponse
    {
        $batch = $request->validate(['batch' => ['sometimes', 'nullable', 'string', 'max:30']])['batch'] ?? null;

        return response()->json($this->service->rekap($batch, $request->user(), $request->only(['jenis', 'tingkat', 'desa', 'status', 'keputusan', 'penilai'])));
    }

    private function jalankan(callable $aksi): JsonResponse
    {
        try {
            return response()->json($aksi());
        } catch (PenilaianGagal $e) {
            return response()->json(['message' => $e->getMessage()], $e->status);
        }
    }
}

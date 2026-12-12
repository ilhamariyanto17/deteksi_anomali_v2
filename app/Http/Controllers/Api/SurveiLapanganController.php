<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\Penilaian\SurveiLapanganService;
use App\Support\JenisPenilaian;
use App\Support\Penilaian\PenilaianGagal;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/**
 * Survei Lapangan (Bagian B spesifikasi, modifikasi: Shift + Di Luar ADM + kontrol tersamar).
 * Aturan buta dan aturan bisnis ada di SurveiLapanganService; controller hanya validasi bentuk data,
 * memanggil service, dan menerjemahkan PenilaianGagal ke kode HTTP.
 *
 *  GET  /api/lapangan/antrian | antrian/progres | titik    penilai (milik sendiri), validator, admin
 *  GET  /api/lapangan/titik/{id}                            pemilik, validator, admin
 *  POST /api/lapangan/titik/{id}/mulai | batal              hanya penilai pemilik
 *  POST /api/lapangan/titik/{id}                            hanya penilai pemilik (simpan konfirmasi)
 *  GET  /api/lapangan/rekap                                 validator, admin
 */
class SurveiLapanganController extends Controller
{
    public function __construct(private SurveiLapanganService $service) {}

    public function antrian(Request $request): JsonResponse
    {
        return response()->json($this->service->antrian($request->user(), $request->only(['jenis', 'status', 'surveyor'])));
    }

    /** Titik beserta koordinat (peta sebaran). Isi sama dengan antrian; kontrol tetap tersamar. */
    public function titik(Request $request): JsonResponse
    {
        return $this->antrian($request);
    }

    public function progres(Request $request): JsonResponse
    {
        return response()->json($this->service->progres($request->user()));
    }

    public function show(Request $request, string $id): JsonResponse
    {
        return $this->jalankan(fn () => $this->service->detail($request->user(), $id));
    }

    public function mulai(Request $request, string $id): JsonResponse
    {
        return $this->jalankan(fn () => $this->service->mulai($request->user(), $id));
    }

    public function batal(Request $request, string $id): JsonResponse
    {
        return $this->jalankan(fn () => $this->service->batal($request->user(), $id));
    }

    public function simpan(Request $request, string $id): JsonResponse
    {
        $data = $request->validate([
            'jenis' => ['sometimes', Rule::in(JenisPenilaian::JENIS_LAPANGAN)],
            'status' => ['required', Rule::in(JenisPenilaian::STATUS_LAPANGAN)],
            'akurasi' => ['nullable', Rule::in(SurveiLapanganService::AKURASI)],
            'pdop' => ['nullable', 'numeric', 'between:0,99.9'],
            'titik_batas' => ['nullable', 'array', 'max:'.SurveiLapanganService::MAKS_TITIK],
            'titik_batas.*.nama' => ['nullable', 'string', 'max:20'],
            'titik_batas.*.x' => ['required', 'numeric', 'between:-100000000,100000000'],
            'titik_batas.*.y' => ['required', 'numeric', 'between:-100000000,100000000'],
            'titik_batas.*.solusi' => ['nullable', Rule::in(SurveiLapanganService::AKURASI)],
            'titik_batas.*.acuan' => ['nullable', Rule::in(SurveiLapanganService::ACUAN)],
            'batas_fisik' => ['nullable', Rule::in(SurveiLapanganService::BATAS_FISIK)],
            'letak_adm' => ['nullable', Rule::in(SurveiLapanganService::LETAK_ADM)],
            'desa_lapangan' => ['nullable', 'string', 'max:100'],
            'dikonfirmasi_aparat' => ['nullable', 'boolean'],
            'penyebab' => ['nullable', Rule::in(JenisPenilaian::PENYEBAB)],
            'foto' => ['nullable', 'array', 'max:10'],
            'foto.*' => ['string', 'max:255'],
            'catatan' => ['nullable', 'string', 'max:2000'],
            'durasi_detik' => ['nullable', 'integer', 'between:0,86400'],
            'dimulai_pada' => ['nullable', 'date'],
            // `nib` dan `pergeseran` dari klien diabaikan: server memakai data titik dan menghitung sendiri.
        ]);

        return $this->jalankan(fn () => $this->service->simpan($request->user(), $id, $data));
    }

    public function rekap(Request $request): JsonResponse
    {
        $batch = $request->validate(['batch' => ['sometimes', 'nullable', 'string', 'max:30']])['batch'] ?? null;

        return response()->json($this->service->rekap($batch, $request->user()));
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

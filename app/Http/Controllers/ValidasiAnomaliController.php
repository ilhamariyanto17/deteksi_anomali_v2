<?php

namespace App\Http\Controllers;

use App\Models\ValidasiSession;
use App\Models\ValidasiStrata;
use App\Models\ValidasiMetric;
use App\Services\ValidasiAnomaliService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\Validator;

class ValidasiAnomaliController extends Controller
{
    protected ValidasiAnomaliService $service;

    public function __construct(ValidasiAnomaliService $service)
    {
        $this->service = $service;
    }

    /**
     * POST /api/validasi/inspect
     * Pratinjau struktur shapefile sebelum dianalisis (dipanggil saat file baru diupload di UI,
     * sebelum tombol "Jalankan Analisis" ditekan).
     */
    public function inspect(Request $request)
    {
        $request->validate([
            'plugin_file' => 'required|file|mimes:zip,rar|max:51200',
            'manual_file' => 'required|file|mimes:zip,rar|max:51200',
        ]);

        try {
            $result = $this->service->inspectShapefiles(
                $request->file('plugin_file'),
                $request->file('manual_file')
            );
            return response()->json($result);
        } catch (\Throwable $e) {
            return response()->json(['message' => $e->getMessage()], 422);
        }
    }

    /**
     * POST /api/validasi/shapefile
     * Endpoint utama Opsi A: upload dua shapefile, checklist sensus/sampling.
     *
     * Body (multipart/form-data):
     *   plugin_file, manual_file  : file .zip/.rar
     *   use_sensus                : boolean (true = mode full, false/absent = sampling)
     *   nama_wilayah              : string, opsional
     *   confidence_level          : float, default 0.95 (hanya dipakai kalau use_sensus=false)
     *   margin_of_error           : float, default 0.05
     */
    public function analyzeShapefile(Request $request)
    {
        $validated = $request->validate([
            'plugin_file'      => 'required|file|mimes:zip,rar|max:51200',
            'manual_file'       => 'required|file|mimes:zip,rar|max:51200',
            'use_sensus'        => 'boolean',
            'nama_wilayah'      => 'nullable|string|max:255',
            'confidence_level'  => 'nullable|numeric|in:0.90,0.95,0.99',
            'margin_of_error'   => 'nullable|numeric|in:0.05,0.10',
        ]);

        $mode = $request->boolean('use_sensus') ? 'full' : 'sampling';

        // Simpan file asli ke storage utk audit trail / re-run di kemudian hari
        $pluginPath = $request->file('plugin_file')->store('validasi/plugin');
        $manualPath = $request->file('manual_file')->store('validasi/manual');

        $session = ValidasiSession::create([
            'nama_wilayah'      => $validated['nama_wilayah'] ?? null,
            'metode'            => 'shapefile',
            'mode_analisis'     => $mode,
            'confidence_level'  => $validated['confidence_level'] ?? 0.95,
            'margin_of_error'   => $validated['margin_of_error'] ?? 0.05,
            'plugin_file_path'  => $pluginPath,
            'manual_file_path'  => $manualPath,
            'status'            => 'processing',
            'user_id'           => $request->user()?->id,
        ]);

        try {
            $result = $this->service->analyzeShapefile(
                $request->file('plugin_file'),
                $request->file('manual_file'),
                $mode,
                [
                    'confidence_level' => $validated['confidence_level'] ?? 0.95,
                    'margin_of_error'  => $validated['margin_of_error'] ?? 0.05,
                ]
            );

            // Ambil CSV detail dari paradigma-api lewat HTTP (GET /api/v1/validasi/detail/{id}) lalu
            // simpan ke storage Laravel. Tidak lagi bergantung pada filesystem bersama, jadi
            // paradigma-api boleh berjalan di server terpisah.
            $detailCsvStoredPath = null;
            if (!empty($result['detail_csv_id'])) {
                $isiCsv = $this->service->ambilDetailCsv($result['detail_csv_id']);
                if ($isiCsv !== null) {
                    $detailCsvStoredPath = 'validasi/detail/' . $session->id . '_detail.csv';
                    Storage::put($detailCsvStoredPath, $isiCsv);
                }
            }

            if ($mode === 'sampling' && !empty($result['strata_design'])) {
                foreach ($result['strata_design'] as $namaStrata => $s) {
                    ValidasiStrata::create([
                        'validasi_session_id' => $session->id,
                        'nama_strata'          => $namaStrata,
                        'populasi_n'           => $s['N'],
                        'sampel_n'             => $s['n'],
                    ]);
                }
            }

            ValidasiMetric::create([
                'validasi_session_id' => $session->id,
                'tingkat_1'            => $result['tingkat_1'],
                'tingkat_2'            => $result['tingkat_2'] ?? null,
                'jaccard_tp'           => $result['jaccard_tp'] ?? null,
                'detail_csv_path'      => $detailCsvStoredPath,
            ]);

            $session->update(['status' => 'done']);

            return response()->json([
                'session_id' => $session->id,
                'result'     => $result,
                'detail_csv_url' => $detailCsvStoredPath ? Storage::url($detailCsvStoredPath) : null,
            ]);

        } catch (\Throwable $e) {
            $session->update(['status' => 'failed', 'error_message' => $e->getMessage()]);
            return response()->json(['message' => 'Analisis gagal: ' . $e->getMessage()], 422);
        }
    }

    /**
     * POST /api/validasi/lapangan
     * Endpoint Opsi B: upload hasil konfirmasi survei lapangan (CSV).
     */
    public function analyzeLapangan(Request $request)
    {
        $validated = $request->validate([
            'survey_file'      => 'required|file|mimes:csv,txt|max:10240',
            'confidence_level' => 'nullable|numeric|in:0.90,0.95,0.99',
        ]);

        $surveyPath = $request->file('survey_file')->store('validasi/survey');

        $session = ValidasiSession::create([
            'metode'           => 'lapangan',
            'confidence_level' => $validated['confidence_level'] ?? 0.95,
            'survey_file_path' => $surveyPath,
            'status'           => 'processing',
            'user_id'          => $request->user()?->id,
        ]);

        try {
            $result = $this->service->analyzeLapangan(
                $request->file('survey_file'),
                $validated['confidence_level'] ?? 0.95
            );

            ValidasiMetric::create([
                'validasi_session_id'  => $session->id,
                'tingkat_1'            => [
                    'overall_accuracy'     => $result['overall_accuracy'],
                    'overall_accuracy_ci_95' => $result['overall_accuracy_ci_95'],
                    'n_survey'             => $result['n_survey'],
                ],
                'per_jenis_lapangan'   => $result['per_jenis'],
            ]);

            $session->update(['status' => 'done']);

            return response()->json(['session_id' => $session->id, 'result' => $result]);

        } catch (\Throwable $e) {
            $session->update(['status' => 'failed', 'error_message' => $e->getMessage()]);
            return response()->json(['message' => 'Analisis gagal: ' . $e->getMessage()], 422);
        }
    }

    /**
     * GET /api/validasi/{session}
     * Ambil kembali hasil sesi validasi sebelumnya (utk histori/riwayat validasi).
     */
    public function show(Request $request, ValidasiSession $session)
    {
        $user = $request->user();
        if ($user && ! $user->isAdmin() && $session->user_id !== $user->id) {
            return response()->json(['message' => 'Anda tidak memiliki akses ke sesi validasi ini.'], 403);
        }
        $session->load(['strata', 'metrics']);
        return response()->json($session);
    }

    /**
     * GET /api/validasi
     * Daftar riwayat validasi (utk tombol "Riwayat Validasi" pada UI existing).
     */
    public function index(Request $request)
    {
        return response()->json(
            ValidasiSession::with('metrics')
                ->when(! $request->user()?->isAdmin(), fn($q) => $q->where('user_id', $request->user()?->id))
                ->when($request->metode, fn($q) => $q->where('metode', $request->metode))
                ->latest()
                ->paginate(20)
        );
    }
}

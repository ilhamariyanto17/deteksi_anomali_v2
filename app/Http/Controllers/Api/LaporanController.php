<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class LaporanController extends Controller
{
    public function jenis(): JsonResponse
    {
        return response()->json([
            ['key' => 'ringkasan', 'nama' => 'Laporan Ringkasan', 'deskripsi' => 'Rekapitulasi kondisi anomali secara umum'],
            ['key' => 'per_wilayah', 'nama' => 'Laporan per Wilayah', 'deskripsi' => 'Laporan anomali per kabupaten/kecamatan/desa'],
            ['key' => 'per_jenis', 'nama' => 'Laporan per Jenis Anomali', 'deskripsi' => 'Rekap per jenis anomali'],
            ['key' => 'petugas', 'nama' => 'Laporan Petugas', 'deskripsi' => 'Rekap kinerja petugas/operator'],
            ['key' => 'perbaikan', 'nama' => 'Laporan Perbaikan', 'deskripsi' => 'Rekap hasil perbaikan data'],
            ['key' => 'bulanan', 'nama' => 'Laporan Bulanan', 'deskripsi' => 'Perkembangan hasil bulan berjalan'],
        ]);
    }

    /**
     * Stub generator laporan. Pada implementasi produksi, endpoint ini
     * dapat mengembalikan PDF (dompdf/barryvdh) atau file Excel
     * (maatwebsite/excel) berdasarkan parameter yang dikirim.
     */
    public function generate(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'jenis_laporan' => 'required|string',
            'tingkat_wilayah' => 'nullable|string',
            'kecamatan_id' => 'nullable|integer',
            'periode' => 'nullable|string',
            'jenis_anomali_id' => 'nullable|integer',
            'format' => 'required|in:pdf,excel',
        ]);

        return response()->json([
            'message' => 'Laporan sedang diproses',
            'file_name' => $validated['jenis_laporan'].'-'.now()->format('Ymd-His').'.'.($validated['format'] === 'pdf' ? 'pdf' : 'xlsx'),
            'status' => 'queued',
        ]);
    }
}

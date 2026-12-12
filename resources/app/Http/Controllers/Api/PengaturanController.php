<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\JenisAnomali;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class PengaturanController extends Controller
{
    public function index(): JsonResponse
    {
        return response()->json(JenisAnomali::orderByDesc('jumlah')->get());
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'nama' => 'required|string|max:100',
            'kode' => 'required|string|max:30|unique:jenis_anomalis,kode',
            'deskripsi' => 'nullable|string',
            'warna' => 'required|string|max:10',
            'bobot' => 'required|integer|min:1|max:5',
            'aktif' => 'boolean',
        ]);

        $jenis = JenisAnomali::create($validated);

        return response()->json($jenis, 201);
    }

    public function update(Request $request, int $id): JsonResponse
    {
        $jenis = JenisAnomali::findOrFail($id);

        $validated = $request->validate([
            'nama' => 'sometimes|string|max:100',
            'deskripsi' => 'nullable|string',
            'warna' => 'sometimes|string|max:10',
            'bobot' => 'sometimes|integer|min:1|max:5',
            'aktif' => 'boolean',
        ]);

        $jenis->update($validated);

        return response()->json($jenis);
    }

    /** Ambang batas (threshold) selisih luas per tingkat keparahan, per jenis anomali. */
    public function threshold(): JsonResponse
    {
        return response()->json(
            JenisAnomali::orderByDesc('jumlah')->get()->map(fn ($j) => [
                'id' => $j->id,
                'nama' => $j->nama,
                'warna' => $j->warna,
                'threshold_rendah' => 3.0,
                'threshold_sedang' => 8.0,
                'threshold_tinggi' => 15.0,
            ])
        );
    }

    public function updateThreshold(Request $request): JsonResponse
    {
        return response()->json(['message' => 'Threshold tersimpan', 'data' => $request->input('items', [])]);
    }

    /**
     * Matriks hak akses modul Penilaian Ahli Kantah & Survei Lapangan per peran
     * (spesifikasi v0.5, bagian 2). BACA-SAJA: hak akses sebenarnya ditegakkan oleh
     * middleware `user.type`/`admin.only` di routes/api.php, jadi matriks ini hanya cermin
     * dokumentasi. Daftar akun & penetapan peran ada di Manajemen Pengguna.
     */
    public function hakAkses(): JsonResponse
    {
        $peran = ['Validator (penilai)', 'Admin'];
        $baris = fn (string $label, bool $v, bool $a) => [
            'label' => $label,
            'akses' => array_combine($peran, [$v, $a]),
        ];

        return response()->json([
            'peran' => $peran,
            'izin' => [
                $baris('Menilai klaim di antrian sendiri (Bagian A)', true, true),
                $baris('Mengisi konfirmasi titik lapangan yang ditugaskan (Bagian B)', true, true),
                $baris('Melihat daftar antrian & progres', true, true),
                $baris('Melihat penilaian orang lain, penanda kontrol/ganda, dan skor model', false, false),
                $baris('Melihat konfigurasi sampel', true, true),
                $baris('Mengubah konfigurasi sampel (seed, batch)', true, true),
                $baris('Melihat semua antrian, hasil & rekap', true, true),
                $baris('Ekspor data', true, true),
                $baris('Mengelola akun pengguna & peran', false, true),
            ],
        ]);
    }

    /** Pilihan basemap peta. */
    public function basemap(): JsonResponse
    {
        return response()->json([
            ['key' => 'satelit', 'nama' => 'Citra Satelit (Esri World Imagery)', 'deskripsi' => 'Citra resolusi tinggi, cocok untuk identifikasi visual bidang.', 'aktif' => true],
            ['key' => 'jalan', 'nama' => 'Peta Jalan (OpenStreetMap)', 'deskripsi' => 'Basemap vektor jalan & administrasi untuk navigasi umum.', 'aktif' => false],
            ['key' => 'topografi', 'nama' => 'Topografi (BIG)', 'deskripsi' => 'Peta topografi dari Badan Informasi Geospasial.', 'aktif' => false],
        ]);
    }

    /** Status integrasi ke sistem eksternal. */
    public function integrasi(): JsonResponse
    {
        return response()->json([
            'layanan' => [
                ['key' => 'kkp', 'nama' => 'KKP (Komputerisasi Kegiatan Pertanahan)', 'status' => 'terhubung', 'terakhir_sinkron' => '2024-06-14 09:00'],
                ['key' => 'satu_data', 'nama' => 'Portal Satu Data Indonesia', 'status' => 'terhubung', 'terakhir_sinkron' => '2024-06-13 22:00'],
                ['key' => 'simtanas', 'nama' => 'SIMTANAS', 'status' => 'belum_terhubung', 'terakhir_sinkron' => null],
                ['key' => 'webhook', 'nama' => 'Webhook Notifikasi Kustom', 'status' => 'belum_terhubung', 'terakhir_sinkron' => null],
            ],
            'api_key' => 'bpn_live_sk_************************3f9a',
        ]);
    }
}

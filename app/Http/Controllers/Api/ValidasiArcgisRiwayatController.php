<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\ValidasiArcgisRiwayat;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * Riwayat "Validasi dengan hasil ArcGIS": simpan, daftar, buka lagi, hapus.
 * Isolasi per kantah sama seperti ValidatorController (admin melihat semua).
 */
class ValidasiArcgisRiwayatController extends Controller
{
    private function batasiKeKantahSendiri($query, Request $request): void
    {
        $user = $request->user();
        if ($user && ! $user->isAdmin()) {
            $query->where('kantah_id', $user->kantah_id);
        }
    }

    private function tolakJikaBukanMilikSendiri(Request $request, ValidasiArcgisRiwayat $r): void
    {
        $user = $request->user();
        if ($user && ! $user->isAdmin() && $r->kantah_id !== $user->kantah_id) {
            abort(403, 'Anda tidak punya akses ke riwayat ini.');
        }
    }

    private function meta(ValidasiArcgisRiwayat $r): array
    {
        return [
            'id' => $r->id,
            'judul' => $r->judul,
            'mode_sumber' => $r->mode_sumber,
            'dataset_kode' => $r->dataset_kode,
            'sumber' => $r->sumber,
            'nama_berkas_1' => $r->nama_berkas_1,
            'nama_berkas_2' => $r->nama_berkas_2,
            'jumlah_persil_1' => $r->jumlah_persil_1,
            'jumlah_persil_2' => $r->jumlah_persil_2,
            'pasang' => $r->pasang,
            'ringkasan' => $r->ringkasan,
            'ukuran_bytes' => $r->ukuran_bytes,
            'pengguna' => $r->user?->name,
            'dibuat_pada' => optional($r->created_at)->toIso8601String(),
        ];
    }

    /** GET /validator/arcgis/riwayat */
    public function index(Request $request): JsonResponse
    {
        $query = ValidasiArcgisRiwayat::with('user:id,name');
        $this->batasiKeKantahSendiri($query, $request);

        return response()->json([
            'data' => $query->latest('id')->limit(200)->get()->map(fn ($r) => $this->meta($r))->values(),
        ]);
    }

    /**
     * POST /validator/arcgis/riwayat (multipart)
     * Field: data (berkas snapshot .json.gz / .json), judul, mode_sumber, dataset_kode, sumber, nama_berkas_1/2,
     * jumlah_persil_1/2, pasang, ringkasan (JSON), pasangan (JSON).
     */
    public function store(Request $request): JsonResponse
    {
        $v = Validator::make($request->all(), [
            'data' => ['required', 'file', 'max:204800'], // 200 MB (sudah terkompresi)
            'judul' => ['nullable', 'string', 'max:150'],
            'mode_sumber' => ['required', 'in:project,unggah'],
            'dataset_kode' => ['nullable', 'string', 'max:60'],
            'sumber' => ['nullable', 'in:sebelum,cleansing'],
            'nama_berkas_1' => ['nullable', 'string', 'max:255'],
            'nama_berkas_2' => ['nullable', 'string', 'max:255'],
            'jumlah_persil_1' => ['nullable', 'integer', 'min:0'],
            'jumlah_persil_2' => ['nullable', 'integer', 'min:0'],
            'pasang' => ['nullable', 'integer', 'min:0'],
            'ringkasan' => ['nullable', 'json'],
            'pasangan' => ['nullable', 'json'],
        ]);
        if ($v->fails()) {
            return response()->json(['message' => $v->errors()->first(), 'errors' => $v->errors()], 422);
        }

        $berkas = $request->file('data');
        $kepala = (string) @file_get_contents($berkas->getRealPath(), false, null, 0, 2);
        $gzip = $kepala === "\x1f\x8b";
        if (! $gzip && ! str_starts_with(ltrim($kepala), '{')) {
            return response()->json(['message' => 'Berkas snapshot tidak valid.'], 422);
        }

        $user = $request->user();
        $nama = Str::uuid()->toString().($gzip ? '.json.gz' : '.json');
        $path = Storage::disk('local')->putFileAs('validasi-arcgis', $berkas, $nama);
        if (! $path) {
            return response()->json(['message' => 'Gagal menyimpan berkas snapshot di server.'], 500);
        }

        $judul = trim((string) $request->input('judul'));
        if ($judul === '') {
            $judul = trim(($request->input('nama_berkas_1') ?: 'Berkas 1').' vs '.($request->input('nama_berkas_2') ?: 'Berkas 2'));
            $judul = Str::limit($judul, 140, '…');
        }

        $r = ValidasiArcgisRiwayat::create([
            'kantah_id' => $user?->kantah_id,
            'user_id' => $user?->id,
            'judul' => $judul,
            'mode_sumber' => $request->input('mode_sumber'),
            'dataset_kode' => $request->input('dataset_kode') ?: null,
            'sumber' => $request->input('sumber') ?: null,
            'nama_berkas_1' => $request->input('nama_berkas_1'),
            'nama_berkas_2' => $request->input('nama_berkas_2'),
            'jumlah_persil_1' => (int) $request->input('jumlah_persil_1', 0),
            'jumlah_persil_2' => (int) $request->input('jumlah_persil_2', 0),
            'pasang' => (int) $request->input('pasang', 0),
            'ringkasan' => $request->filled('ringkasan') ? json_decode($request->input('ringkasan'), true) : null,
            'pasangan' => $request->filled('pasangan') ? json_decode($request->input('pasangan'), true) : null,
            'path_data' => $path,
            'gzip' => $gzip,
            'ukuran_bytes' => $berkas->getSize(),
        ]);

        return response()->json(['data' => $this->meta($r->load('user:id,name'))], 201);
    }

    /** GET /validator/arcgis/riwayat/{riwayat} — metadata satu riwayat. */
    public function show(Request $request, ValidasiArcgisRiwayat $riwayat): JsonResponse
    {
        $this->tolakJikaBukanMilikSendiri($request, $riwayat);

        return response()->json(['data' => $this->meta($riwayat->load('user:id,name')) + ['pasangan' => $riwayat->pasangan]]);
    }

    /**
     * GET /validator/arcgis/riwayat/{riwayat}/data — isi snapshot (JSON). Dikirim apa adanya dengan
     * Content-Encoding: gzip bila tersimpan terkompres, sehingga browser membukanya otomatis.
     */
    public function data(Request $request, ValidasiArcgisRiwayat $riwayat): StreamedResponse|JsonResponse
    {
        $this->tolakJikaBukanMilikSendiri($request, $riwayat);

        $disk = Storage::disk('local');
        if (! $disk->exists($riwayat->path_data)) {
            return response()->json(['message' => 'Berkas snapshot sudah tidak ada di server.'], 404);
        }

        $headers = ['Content-Type' => 'application/json; charset=utf-8', 'Content-Length' => (string) $disk->size($riwayat->path_data)];
        if ($riwayat->gzip) {
            $headers['Content-Encoding'] = 'gzip';
        }

        return $disk->response($riwayat->path_data, null, $headers);
    }

    /** DELETE /validator/arcgis/riwayat/{riwayat} — hapus riwayat beserta berkas snapshot-nya. */
    public function destroy(Request $request, ValidasiArcgisRiwayat $riwayat): JsonResponse
    {
        $this->tolakJikaBukanMilikSendiri($request, $riwayat);
        $riwayat->delete();

        return response()->json(['message' => 'Riwayat dihapus.']);
    }
}

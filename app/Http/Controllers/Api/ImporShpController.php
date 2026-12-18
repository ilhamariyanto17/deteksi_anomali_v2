<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\ShpDataset;
use App\Models\ShpFeature;
use App\Models\ShpFeatureValidasi;
use App\Models\ShpPersilCleansing;
use App\Models\ShpTitik;
use App\Models\ShpUpload;
use App\Models\ShpVektor;
use App\Support\AnomaliSldBuilder;
use App\Support\PenandaDuplikat;
use App\Support\ShpImportService;
use App\Support\TitikSldBuilder;
use App\Support\VektorSldBuilder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;

class ImporShpController extends Controller
{
    public function __construct(private readonly ShpImportService $service)
    {
    }

    /** Daftar kategori/dataset (project) beserta ringkasannya (untuk tabel "Kategori Data Tersimpan").
     *  User role "kantah" hanya melihat project milik kantah-nya sendiri; role "admin" melihat semua.
     *  Sejak perubahan ini: HANYA project yang memang punya data di jalur user yang login (checker ->
     *  shp_features, validator -> shp_features_validasi) yang ditampilkan, dan seluruh angka/wilayah/
     *  kelurahan/upload-terbaru di tiap baris murni dari jalur itu saja — bukan gabungan checker+validator. */
    public function index(Request $request): JsonResponse
    {
        $tipeData = $this->tipeDataDaftar($request);

        $modelFitur = match ($tipeData) {
            'validator' => ShpFeatureValidasi::class,
            'cleansing' => ShpPersilCleansing::class,
            default => ShpFeature::class,
        };

        $query = ShpDataset::with('kantah');
        $this->batasiKeKantahSendiri($query, $request);
        $semua = $query->orderByDesc('updated_at')->get();
        if ($semua->isEmpty()) {
            return response()->json(['data' => []]);
        }
        $ids = $semua->pluck('id')->all();

        // PERFORMA: dulu tiap dataset menjalankan ~7 query ke tabel bidang (whereHas, DISTINCT kecamatan,
        // DISTINCT kelurahan, COUNT fitur, COUNT anomali, ...). Dengan jutaan baris itu bisa puluhan detik
        // -> request kena timeout -> tabel "Kategori Data Tersimpan" kosong. Sekarang hanya 2 pass ke tabel
        // bidang (hitungan + kombinasi wilayah) untuk SEMUA dataset sekaligus, lewat GROUP BY dataset_id.
        $hitung = $modelFitur::query()
            ->whereIn('dataset_id', $ids)
            ->selectRaw("dataset_id, COUNT(*) AS total_fitur, SUM(CASE WHEN status_anomali = 'anomali' THEN 1 ELSE 0 END) AS total_anomali")
            ->groupBy('dataset_id')
            ->get()
            ->keyBy('dataset_id');

        // Hanya project yang punya data di jalur ini (setara whereHas versi lama).
        $daftar = $semua->filter(fn (ShpDataset $d) => (int) ($hitung->get($d->id)?->total_fitur ?? 0) > 0)->values();
        if ($daftar->isEmpty()) {
            return response()->json(['data' => []]);
        }
        $ids = $daftar->pluck('id')->all();

        $kombinasi = $modelFitur::query()
            ->whereIn('dataset_id', $ids)
            ->where(fn ($q) => $q->whereNotNull('kecamatan')->orWhereNotNull('kelurahan'))
            ->select('dataset_id', 'kecamatan', 'kelurahan')
            ->distinct()
            ->get()
            ->groupBy('dataset_id');

        $gabungNilai = function ($baris, string $kolom): ?string {
            $nilai = $baris->pluck($kolom)
                ->map(fn ($v) => trim((string) $v))
                ->filter(fn ($v) => $v !== '')
                ->unique()
                ->sort()
                ->values();

            return $nilai->isEmpty() ? null : $nilai->implode(', ');
        };

        $hitungUpload = ShpUpload::query()
            ->whereIn('dataset_id', $ids)->where('tipe_data', $tipeData)->where('jenis_geometri', 'polygon')
            ->selectRaw('dataset_id, COUNT(*) AS total')->groupBy('dataset_id')
            ->pluck('total', 'dataset_id');

        // Upload polygon terbaru PER dataset.
        $uploadTerbaru = ShpUpload::query()
            ->whereIn('dataset_id', $ids)->where('tipe_data', $tipeData)->where('jenis_geometri', 'polygon')
            ->orderByDesc('diunggah_pada')
            ->get()
            ->groupBy('dataset_id')
            ->map(fn ($u) => $u->first());

        $hitungTitik = ShpTitik::query()
            ->whereIn('dataset_id', $ids)->where('tipe_data', $tipeData)
            ->selectRaw('dataset_id, COUNT(*) AS total')->groupBy('dataset_id')
            ->pluck('total', 'dataset_id');

        $hitungVektor = ShpVektor::query()
            ->whereIn('dataset_id', $ids)->where('tipe_data', $tipeData)
            ->selectRaw('dataset_id, COUNT(*) AS total')->groupBy('dataset_id')
            ->pluck('total', 'dataset_id');

        $datasets = $daftar->map(function (ShpDataset $d) use (
            $tipeData, $hitung, $kombinasi, $gabungNilai, $hitungUpload, $uploadTerbaru, $hitungTitik, $hitungVektor
        ) {
            $up = $uploadTerbaru->get($d->id);
            $baris = $kombinasi->get($d->id, collect());

            return [
                'id' => $d->id,
                'kode' => $d->kode,
                'nama' => $d->nama,
                'wilayah' => $gabungNilai($baris, 'kecamatan'),
                'kelurahan' => $gabungNilai($baris, 'kelurahan'),
                'kantah' => $d->kantah ? ['id' => $d->kantah->id, 'kode' => $d->kantah->kode, 'nama' => $d->kantah->nama] : null,
                'total_upload' => (int) ($hitungUpload[$d->id] ?? 0),
                'total_titik' => (int) ($hitungTitik[$d->id] ?? 0),
                'total_vektor' => (int) ($hitungVektor[$d->id] ?? 0),
                'total_fitur' => (int) ($hitung->get($d->id)?->total_fitur ?? 0),
                'total_anomali' => (int) ($hitung->get($d->id)?->total_anomali ?? 0),
                'diperbarui_pada' => $d->updated_at,
                'upload_terbaru' => $up ? [
                    'id' => $up->id,
                    'nama_file_asli' => $up->nama_file_asli,
                    'diunggah_pada' => $up->diunggah_pada,
                    'diunggah_oleh' => $up->diunggah_oleh,
                    'path_zip' => $up->path_zip,
                ] : null,
                'tipe_data' => $tipeData,
                'sumber' => $tipeData === 'cleansing' ? 'cleansing' : 'standar',
            ];
        })->values();

        return response()->json(['data' => $datasets]);
    }

    /**
     * Upload data spasial baru. Body: multipart/form-data
     *  - file: zip berisi .shp/.dbf/.shx/.prj, ATAU GeoPackage (.gpkg, langsung
     *    atau di dalam zip). Jenis datanya ditentukan OTOMATIS dari tipe geometri:
     *    Polygon -> bidang tanah (shp_features), Point -> titik pendukung
     *    (shp_titik), Line -> vektor pendukung (shp_vektor). Satu file = satu layer.
     *  - kategori: kode kategori, mis. "cimahi_a" (dibuat otomatis bila belum ada)
     *  - nama, wilayah: opsional, hanya dipakai saat kategori baru dibuat
     *  - kantah_id: WAJIB diisi admin bila project baru / belum punya pemilik.
     *    Diabaikan untuk user kantah (selalu memakai kantah miliknya sendiri).
     *
     * Kepemilikan kantah: project selalu terikat ke satu kantah. Titik dan
     * bidang mengikuti kantah project-nya, jadi kantah lain tidak bisa melihatnya.
     */
    public function store(Request $request): JsonResponse
    {
        $validator = Validator::make($request->all(), [
            // maks 1GB (1024 * 1024 KB). Format: .zip (shapefile, atau berisi satu .gpkg) ATAU .gpkg langsung.
            'file' => ['required', 'file', 'max:1048576', function (string $atribut, $berkas, \Closure $gagal) {
                if (! $berkas instanceof \Illuminate\Http\UploadedFile) {
                    return;
                }
                $ekstensi = strtolower((string) $berkas->getClientOriginalExtension());
                if ($ekstensi === 'gpkg') {
                    // GeoPackage = database SQLite; ekstensi saja tidak cukup, cek header berkasnya.
                    if (! \App\Support\GeoPackageReader::adalahGeoPackage((string) $berkas->getRealPath())) {
                        $gagal('Berkas .gpkg bukan GeoPackage yang valid.');
                    }

                    return;
                }
                if ($ekstensi !== 'zip' || $berkas->guessExtension() !== 'zip') {
                    $gagal('File harus berformat .zip (shapefile) atau .gpkg (GeoPackage).');
                }
            }],
            'kategori' => ['required', 'string', 'max:60'],
            'nama' => ['nullable', 'string', 'max:150'],
            'wilayah' => ['nullable', 'string', 'max:150'],
            'kantah_id' => ['nullable', 'integer', 'exists:kantah,id'],
            // Tujuan impor: 'standar' (-> shp_features, default) atau 'cleansing' (-> shp_persil_cleansing).
            'tujuan' => ['nullable', 'string', 'in:standar,cleansing'],
        ]);

        if ($validator->fails()) {
            return response()->json(['message' => 'Data tidak valid', 'errors' => $validator->errors()], 422);
        }

        $user = $request->user();
        $tujuan = $request->input('tujuan', 'standar') ?: 'standar';

        // Data cleansing hanya untuk jalur checker (bukan validator), sama seperti
        // aturan penyimpanan hasil PARADIGM-A ke project.
        if ($tujuan === 'cleansing' && $user->isValidator()) {
            return response()->json([
                'message' => 'Tujuan "Data Cleansing" tidak tersedia untuk akun validator.',
                'errors' => ['tujuan' => ['Akun validator hanya dapat memakai Data Sebelum Cleansing.']],
            ], 403);
        }
        $kodeDataset = Str::slug((string) $request->input('kategori'), '_');
        $datasetAda = ShpDataset::where('kode', $kodeDataset)->first();

        // Tentukan kantah tujuan:
        //  - user kantah -> selalu kantah miliknya sendiri
        //  - admin       -> kantah_id dari request, atau pemilik project yang sudah ada
        if ($user->isAdmin()) {
            $kantahTujuan = $request->integer('kantah_id') ?: $datasetAda?->kantah_id;
            if (! $kantahTujuan) {
                return response()->json([
                    'message' => 'Pilih kantah tujuan (kantah_id) — project harus dimiliki oleh satu kantah.',
                    'errors' => ['kantah_id' => ['Kantah tujuan wajib dipilih untuk project baru.']],
                ], 422);
            }
            if ($datasetAda?->kantah_id && $datasetAda->kantah_id !== $kantahTujuan) {
                return response()->json([
                    'message' => 'Project ini sudah dimiliki kantah lain; kantah_id yang dipilih tidak sesuai.',
                ], 422);
            }
        } else {
            $kantahTujuan = $user->kantah_id;
            if (! $kantahTujuan) {
                return response()->json([
                    'message' => 'Akun Anda belum terhubung ke kantah manapun — hubungi admin.',
                ], 403);
            }
            if ($datasetAda?->kantah_id && $datasetAda->kantah_id !== $kantahTujuan) {
                return response()->json([
                    'message' => 'Kategori ini milik kantah lain — Anda tidak punya akses untuk mengunggah ke sana.',
                ], 403);
            }
        }

        $dataset = $this->service->temukanAtauBuatDataset(
            $request->string('kategori'),
            $request->input('nama'),
            $request->input('wilayah'),
            $kantahTujuan,
        );

        // Project lama tanpa pemilik (mis. dibuat sebelum sistem kantah ada, atau oleh admin)
        // langsung diberi pemilik saat pertama kali diunggah lewat jalur ini.
        if (! $dataset->kantah_id) {
            $dataset->update(['kantah_id' => $kantahTujuan]);
        }

        try {
            // 'cleansing' -> shp_persil_cleansing; selain itu mengikuti tipe user
            // (checker -> shp_features, validator -> shp_features_validasi).
            $tipeData = $tujuan === 'cleansing'
                ? 'cleansing'
                : ($user->isValidator() ? 'validator' : 'checker');
            $upload = $this->service->proses($dataset, $request->file('file'), $user->name, $tipeData);
        } catch (\Throwable $e) {
            if ($dataset->wasRecentlyCreated) {
                $dataset->delete();
            }

            return response()->json([
                'message' => 'Gagal memproses file: '.$e->getMessage(),
            ], 422);
        }

        return response()->json([
            'message' => match (true) {
                $tipeData === 'cleansing' => 'File berhasil diimpor sebagai Data Cleansing.',
                $upload->jenis_geometri === 'point' => 'File titik pendukung berhasil diimpor.',
                $upload->jenis_geometri === 'line' => 'File vektor (garis) berhasil diimpor.',
                default => 'File berhasil diimpor.',
            },
            'tujuan' => $tujuan,
            'dataset' => $dataset->fresh(),
            'upload' => $upload,
        ], 201);
    }

    /**
     * Titik pendukung (POINT, mis. overlap/gap) milik satu dataset sebagai
     * GeoJSON FeatureCollection. Isolasi kantah dijaga DI SERVER (bukan di
     * browser): user kantah yang meminta dataset milik kantah lain mendapat 403,
     * dan jalur checker/validator mengikuti tipe user yang login.
     *
     * Query opsional: jenis (overlap|gap), perbaikan (cari sebagian teks),
     * limit (default 5000, maks 20000), page.
     */
    public function titik(Request $request, string $kode): JsonResponse
    {
        $dataset = ShpDataset::where('kode', $kode)->firstOrFail();
        $this->tolakJikaBukanKantahSendiri($request, $dataset);

        $tipeData = $this->tipeDataDaftar($request);

        $query = ShpTitik::query()
            ->where('dataset_id', $dataset->id)
            ->where('tipe_data', $tipeData);

        if ($request->filled('jenis')) {
            $query->where('jenis', $request->input('jenis'));
        }
        if ($request->filled('perbaikan')) {
            $query->where('perbaikan', 'ilike', '%'.$request->input('perbaikan').'%');
        }

        $total = (clone $query)->count();

        $limit = min(max((int) $request->input('limit', 5000), 1), 20000);
        $halaman = max(1, (int) $request->input('page', 1));

        $baris = $query
            ->select([
                'id', 'anomali_id', 'id_blok', 'id_persil_1', 'id_persil_2',
                'jenis', 'luas', 'perbaikan', 'atribut_lain',
                DB::raw('ST_AsGeoJSON(geom) as geom_json'),
            ])
            ->orderBy('id')
            ->forPage($halaman, $limit)
            ->get();

        $fitur = $baris->map(fn ($t) => [
            'type' => 'Feature',
            'id' => $t->id,
            'geometry' => $t->geom_json ? json_decode($t->geom_json, true) : null,
            'properties' => [
                'anomali_id' => $t->anomali_id,
                'id_blok' => $t->id_blok,
                'id_persil_1' => $t->id_persil_1,
                'id_persil_2' => $t->id_persil_2,
                'jenis' => $t->jenis,
                'luas' => $t->luas,
                'perbaikan' => $t->perbaikan,
                'atribut_lain' => $t->atribut_lain,
            ],
        ])->values();

        return response()->json([
            'type' => 'FeatureCollection',
            'dataset' => ['kode' => $dataset->kode, 'nama' => $dataset->nama],
            'tipe_data' => $tipeData,
            'total' => $total,
            'halaman' => $halaman,
            'jumlah_ditampilkan' => $fitur->count(),
            'features' => $fitur,
        ]);
    }

    /**
     * Vektor pendukung (LINE / garis) milik satu dataset sebagai GeoJSON
     * FeatureCollection. Isolasi kantah dijaga DI SERVER (sama seperti titik()):
     * user kantah yang meminta dataset milik kantah lain mendapat 403, dan jalur
     * checker/validator mengikuti tipe user yang login.
     *
     * Query opsional: id_blok, vp_id (cari sebagian teks), limit (default 5000,
     * maks 20000), page.
     */
    public function vektor(Request $request, string $kode): JsonResponse
    {
        $dataset = ShpDataset::where('kode', $kode)->firstOrFail();
        $this->tolakJikaBukanKantahSendiri($request, $dataset);

        $tipeData = $this->tipeDataDaftar($request);

        $query = ShpVektor::query()
            ->where('dataset_id', $dataset->id)
            ->where('tipe_data', $tipeData);

        if ($request->filled('id_blok')) {
            $query->where('id_blok', $request->input('id_blok'));
        }
        if ($request->filled('vp_id')) {
            $query->where('vp_id', 'ilike', '%'.$request->input('vp_id').'%');
        }

        $total = (clone $query)->count();

        $limit = min(max((int) $request->input('limit', 5000), 1), 20000);
        $halaman = max(1, (int) $request->input('page', 1));

        $baris = $query
            ->select([
                'id', 'vp_id', 'id_blok', 'id_fitur', 'atribut_lain',
                DB::raw('ST_AsGeoJSON(geom) as geom_json'),
            ])
            ->orderBy('id')
            ->forPage($halaman, $limit)
            ->get();

        $fitur = $baris->map(fn ($v) => [
            'type' => 'Feature',
            'id' => $v->id,
            'geometry' => $v->geom_json ? json_decode($v->geom_json, true) : null,
            'properties' => [
                'vp_id' => $v->vp_id,
                'id_blok' => $v->id_blok,
                'id_fitur' => $v->id_fitur,
                'atribut_lain' => $v->atribut_lain,
            ],
        ])->values();

        return response()->json([
            'type' => 'FeatureCollection',
            'dataset' => ['kode' => $dataset->kode, 'nama' => $dataset->nama],
            'tipe_data' => $tipeData,
            'total' => $total,
            'halaman' => $halaman,
            'jumlah_ditampilkan' => $fitur->count(),
            'features' => $fitur,
        ]);
    }

    /**
     * Polygon (bidang) yang terkait dengan SATU titik — dipakai untuk menyorot
     * (highlight) bidang di peta saat titik overlap/gap diklik.
     *
     * Pencocokan: ID_PERSIL_ (id_persil_1) dan ID_PERSIL_1 (id_persil_2) milik
     * titik dicocokkan PERSIS dengan kolom `id` bidang (yang berasal dari kolom
     * ID di file polygon). Yang dicari hanya di project milik kantah yang sama
     * dengan titik tsb (bukan hanya project yang sama, karena overlap bisa
     * terjadi di perbatasan dua project satu kantah), dan hanya di jalur
     * checker/validator sesuai tipe user yang login.
     *
     * Response menyertakan `ids_tidak_ditemukan` supaya ketidakcocokan format ID
     * langsung kelihatan (bukan sekadar "tidak ada yang tersorot").
     */
    public function persilTitik(Request $request, string $kode, int $titik): JsonResponse
    {
        $dataset = ShpDataset::where('kode', $kode)->firstOrFail();
        $this->tolakJikaBukanKantahSendiri($request, $dataset);

        $tipeData = $this->tipeDataDaftar($request);

        $t = ShpTitik::where('dataset_id', $dataset->id)
            ->where('tipe_data', $tipeData)
            ->findOrFail($titik);

        return $this->susunPersilTitik($dataset, $t, $tipeData);
    }

    /**
     * Sama dengan persilTitik(), tapi cukup dengan ID titik (tanpa kode project) —
     * dipakai klik titik di peta (Beranda/WebGIS): GetFeatureInfo layer shp_titik hanya
     * memberi id titik. Project & jalur data (checker/validator) diambil dari titik itu
     * sendiri, jadi admin yang melihat dua jalur sekaligus tetap mendapat bidang yang benar.
     * Isolasi kantah tetap berlaku (non-admin hanya titik di project kantah-nya).
     */
    public function persilTitikLangsung(Request $request, int $titik): JsonResponse
    {
        $t = ShpTitik::with('dataset')->findOrFail($titik);
        $dataset = $t->dataset ?? abort(404);
        $this->tolakJikaBukanKantahSendiri($request, $dataset);

        return $this->susunPersilTitik($dataset, $t, in_array($t->tipe_data, ['validator', 'cleansing'], true) ? $t->tipe_data : 'checker');
    }

    /**
     * Bidang tanah menurut daftar ID (`ids[]=...`) — dipakai klik titik overlap/gap di peta:
     * id_persil_1 & id_persil_2 titik dicocokkan PERSIS dengan kolom `id` bidang.
     * Tidak bergantung pada ID titik, jadi tetap jalan walau GetFeatureInfo tidak membawa id titik.
     *
     * Jalur data mengikuti user (checker -> shp_features, validator -> shp_features_validasi,
     * admin -> keduanya); non-admin hanya mencari di project milik kantah-nya.
     */
    public function persilByIds(Request $request): JsonResponse
    {
        $ids = collect((array) $request->input('ids', []))
            ->map(fn ($v) => trim((string) $v))
            ->filter(fn ($v) => $v !== '')
            ->unique()
            ->take(10)
            ->values();

        $user = $request->user();
        $kelas = $user?->isChecker() ? [ShpFeature::class]
            : ($user?->isValidator() ? [ShpFeatureValidasi::class] : [ShpFeature::class, ShpFeatureValidasi::class]);

        $baris = collect();
        if ($ids->isNotEmpty()) {
            foreach ($kelas as $modelClass) {
                $q = $modelClass::query()
                    ->whereIn('id', $ids->all())
                    ->select([
                        'id', 'dataset_id', 'nib', 'kecamatan', 'kelurahan',
                        'luas_peta', 'status_anomali',
                        DB::raw('ST_AsGeoJSON(geom) as geom_json'),
                    ]);
                if ($user && ! $user->isAdmin()) {
                    $q->whereIn('dataset_id', ShpDataset::where('kantah_id', $user->kantah_id)->select('id'));
                }
                $baris = $baris->concat($q->get());
            }
        }

        $denganGeom = $baris->filter(fn ($b) => $b->geom_json);
        $ditemukan = $denganGeom->pluck('id')->map(fn ($v) => (string) $v)->unique()->all();

        return response()->json([
            'type' => 'FeatureCollection',
            'ids_dicari' => $ids->all(),
            'ids_tidak_ditemukan' => $ids->reject(fn ($id) => in_array($id, $ditemukan, true))->values()->all(),
            'features' => $denganGeom->map(fn ($b) => [
                'type' => 'Feature',
                'id' => (string) $b->id,
                'geometry' => json_decode($b->geom_json, true),
                'properties' => [
                    'id' => (string) $b->id,
                    'dataset_id' => $b->dataset_id,
                    'nib' => $b->nib,
                    'kecamatan' => $b->kecamatan,
                    'kelurahan' => $b->kelurahan,
                    'luas_peta' => $b->luas_peta,
                    'status_anomali' => $b->status_anomali,
                ],
            ])->values(),
        ]);
    }

    private function susunPersilTitik(ShpDataset $dataset, ShpTitik $t, string $tipeData): JsonResponse
    {
        $idDicari = collect([$t->id_persil_1, $t->id_persil_2])
            ->map(fn ($v) => trim((string) $v))
            ->filter(fn ($v) => $v !== '')
            ->unique()
            ->values();

        $modelClass = match ($tipeData) {
            'validator' => ShpFeatureValidasi::class,
            'cleansing' => ShpPersilCleansing::class,
            default => ShpFeature::class,
        };

        $datasetIds = $dataset->kantah_id
            ? ShpDataset::where('kantah_id', $dataset->kantah_id)->pluck('id')->all()
            : [$dataset->id];

        $baris = $idDicari->isEmpty()
            ? collect()
            : $modelClass::query()
                ->whereIn('dataset_id', $datasetIds)
                ->whereIn('id', $idDicari->all())
                ->select([
                    'id', 'dataset_id', 'nib', 'kecamatan', 'kelurahan',
                    'luas_peta', 'status_anomali',
                    DB::raw('ST_AsGeoJSON(geom) as geom_json'),
                ])
                ->get();

        $ditemukan = $baris->pluck('id')->map(fn ($v) => (string) $v)->all();

        return response()->json([
            'type' => 'FeatureCollection',
            'titik' => [
                'id' => $t->id,
                'anomali_id' => $t->anomali_id,
                'jenis' => $t->jenis,
            ],
            'tipe_data' => $tipeData,
            'ids_dicari' => $idDicari->all(),
            'ids_tidak_ditemukan' => $idDicari->reject(fn ($id) => in_array($id, $ditemukan, true))->values()->all(),
            'features' => $baris->map(fn ($b) => [
                'type' => 'Feature',
                'id' => (string) $b->id,
                'geometry' => $b->geom_json ? json_decode($b->geom_json, true) : null,
                'properties' => [
                    'id' => (string) $b->id,
                    'dataset_id' => $b->dataset_id,
                    'nib' => $b->nib,
                    'kecamatan' => $b->kecamatan,
                    'kelurahan' => $b->kelurahan,
                    'luas_peta' => $b->luas_peta,
                    'status_anomali' => $b->status_anomali,
                ],
            ])->values(),
        ]);
    }

    /**
     * Sumber data yang diminta halaman Impor Data lewat query `sumber`:
     *  - 'standar' (default): data SEBELUM cleansing — shp_features (checker) / shp_features_validasi (validator)
     *  - 'cleansing': data hasil cleansing — shp_persil_cleansing (tidak tersedia untuk validator)
     * Mengembalikan nilai tipe_data: 'checker' | 'validator' | 'cleansing'.
     */
    private function tipeDataDaftar(Request $request): string
    {
        $user = $request->user();
        if ($user?->isValidator()) {
            return 'validator';
        }

        return $request->input('sumber') === 'cleansing' ? 'cleansing' : 'checker';
    }

    /** Relasi tabel bidang untuk satu dataset sesuai tipe_data ('checker' | 'validator' | 'cleansing'). */
    private function relasiFiturUntuk(ShpDataset $dataset, string $tipeData)
    {
        return match ($tipeData) {
            'validator' => $dataset->featuresValidasi(),
            'cleansing' => $dataset->persilCleansing(),
            default => $dataset->features(),
        };
    }

    /**
     * Detail satu dataset: metadata, riwayat upload, ATRIBUT fiturnya (tabel),
     * dan konfigurasi GeoServer untuk merender bidangnya di peta.
     */
    public function show(Request $request, string $kode): JsonResponse
    {
        $dataset = ShpDataset::where('kode', $kode)->firstOrFail();
        $this->tolakJikaBukanKantahSendiri($request, $dataset);

        $user = $request->user();
        // Query `sumber=cleansing` -> bidang dibaca dari shp_persil_cleansing (hanya checker/admin);
        // selain itu data standar (shp_features / shp_features_validasi) seperti biasa.
        $tipeData = $this->tipeDataDaftar($request);
        $relasiFitur = $this->relasiFiturUntuk($dataset, $tipeData);
        $adalahCleansing = $tipeData === 'cleansing';
        $layerBidang = $adalahCleansing ? config('geoserver.layer_persil_cleansing') : config('geoserver.layer');
        $query = $relasiFitur->punyaGeometri();

        // Filter "jenis anomali" (dropdown di panel "Daftar Bidang" halaman
        // Impor Data). Memakai kolom boolean scalar yang sama dengan
        // ShpFeature::KOLOM_JENIS_ANOMALI, satu sumber kebenaran yang sama
        // dipakai CQL_FILTER WMS di halaman Peta.
        //
        // $kategoriTerpilih disimpan terpisah (bukan cuma dipakai untuk
        // ->where() di query di bawah) supaya bisa diteruskan juga ke
        // AnomaliSldBuilder::build() di response JSON — lihat catatan di
        // 'geoserver'/'geoserver_validasi' di bawah kenapa ini PENTING.
        $kategoriTerpilih = $request->filled('jenis_anomali') ? $request->input('jenis_anomali') : null;
        if ($kategoriTerpilih !== null) {
            $kolom = ShpFeature::KOLOM_JENIS_ANOMALI[$kategoriTerpilih] ?? null;
            if ($kolom) {
                $query->where($kolom, true);
            }
        }

        // Filter "status anomali" (dropdown Sehat/Anomali di panel "Daftar
        // Bidang") — SEBELUMNYA parameter ini (dikirim frontend sebagai
        // `statusAnomali`, otomatis jadi `status_anomali` lewat konversi
        // snake_case di resources/js/api/client.js) sama sekali tidak dibaca
        // di sini, jadi dropdown tidak berpengaruh apa pun ke tabel & selalu
        // menampilkan seluruh data tanpa terfilter.
        // Dipakai kolom `status_anomali` yang sama dengan yang sudah dipakai
        // index() di atas (`where('status_anomali', 'anomali')`) supaya
        // definisi "anomali" konsisten di seluruh aplikasi.
        if ($request->filled('status_anomali')) {
            $nilai = $request->input('status_anomali');
            if ($nilai === 'anomali') {
                $query->where('status_anomali', 'anomali');
            } elseif ($nilai === 'sehat') {
                $query->where(function ($q) {
                    $q->whereNull('status_anomali')->orWhere('status_anomali', '!=', 'anomali');
                });
            }
        }

        // (Tambahan) Pencarian bebas berdasarkan NIB (kotak "Cari NIB..." di
        // panel "Daftar Bidang") — parsial & tidak peka huruf besar/kecil,
        // supaya user bisa cari cukup dengan sebagian nomor (mis. "0001").
        // ILIKE dipakai (bukan LIKE) karena database-nya PostgreSQL.
        if ($request->filled('nib')) {
            $query->where('nib', 'ilike', '%'.$request->input('nib').'%');
        }

        $totalFitur = $query->count();

        // Filter jenis DUPLIKAT (ID Persil / NIB / Geometri): urutkan per kelompok
        // kembar supaya baris yang saling kembar tampil BERDAMPINGAN di tabel.
        // Sengaja dipasang SETELAH count() — PostgreSQL menolak `count(*)` yang
        // disertai ORDER BY kolom non-agregat.
        if ($kategoriTerpilih !== null && isset(PenandaDuplikat::JENIS[$kategoriTerpilih])) {
            $query->orderBy(PenandaDuplikat::JENIS[$kategoriTerpilih]['grup'])->orderBy('id');
        }

        $limit = (int) $request->input('limit', 2000);
        $halaman = max(1, (int) $request->input('page', 1));
        if ($limit > 0) {
            $query->forPage($halaman, $limit);
        }

        $fitur = $query->get()->map->toAtributArray();

        $bboxRow = $this->relasiFiturUntuk($dataset, $tipeData)
            ->punyaGeometri()
            ->select(DB::raw('ST_Extent(geom) as bbox'))->first();
        $bbox = null;
        if ($bboxRow?->bbox && preg_match('/BOX\(([-\d.]+) ([-\d.]+),([-\d.]+) ([-\d.]+)\)/', $bboxRow->bbox, $m)) {
            $bbox = ['minx' => (float) $m[1], 'miny' => (float) $m[2], 'maxx' => (float) $m[3], 'maxy' => (float) $m[4]];
        }

        // Fallback: project yang belum punya bidang (polygon) tapi sudah punya titik
        // pendukung -> peta tetap diarahkan ke sebaran titik.
        if (! $bbox) {
            $bboxTitik = $dataset->titik()->where('tipe_data', $tipeData)->whereNotNull('geom')
                ->select(DB::raw('ST_Extent(geom) as bbox'))->first();
            if ($bboxTitik?->bbox && preg_match('/BOX\(([-\d.]+) ([-\d.]+),([-\d.]+) ([-\d.]+)\)/', $bboxTitik->bbox, $mt)) {
                $bbox = ['minx' => (float) $mt[1], 'miny' => (float) $mt[2], 'maxx' => (float) $mt[3], 'maxy' => (float) $mt[4]];
            }
        }

        // Fallback berikutnya: belum ada bidang & titik, tapi sudah ada vektor garis.
        if (! $bbox) {
            $bboxVektor = $dataset->vektor()->where('tipe_data', $tipeData)->whereNotNull('geom')
                ->select(DB::raw('ST_Extent(geom) as bbox'))->first();
            if ($bboxVektor?->bbox && preg_match('/BOX\(([-\d.]+) ([-\d.]+),([-\d.]+) ([-\d.]+)\)/', $bboxVektor->bbox, $mv)) {
                $bbox = ['minx' => (float) $mv[1], 'miny' => (float) $mv[2], 'maxx' => (float) $mv[3], 'maxy' => (float) $mv[4]];
            }
        }

        $anomaliPerJenis = collect(ShpFeature::LABEL_JENIS_ANOMALI)
            ->map(function ($label, $kode) use ($dataset, $tipeData) {
                $kolom = ShpFeature::KOLOM_JENIS_ANOMALI[$kode] ?? null;
                $relasi = $this->relasiFiturUntuk($dataset, $tipeData);
                $jumlah = $kolom ? $relasi->where($kolom, true)->count() : 0;

                return ['kode' => $kode, 'label' => $label, 'jumlah' => $jumlah];
            })
            ->values();

        // Tampilan Data Cleansing: angka ringkasan project (kartu atas) harus dari
        // shp_persil_cleansing, bukan dari total_fitur/total_anomali data standar.
        // Hanya di instance response ini — TIDAK disimpan ke database.
        if ($adalahCleansing) {
            $dataset->setAttribute('total_fitur', $dataset->persilCleansing()->count());
            $dataset->setAttribute('total_anomali', $dataset->persilCleansing()->where('status_anomali', 'anomali')->count());
        }

        return response()->json([
            'dataset' => $dataset,
            // Riwayat upload dipisah: tampilan cleansing hanya upload cleansing, tampilan standar tanpa upload cleansing.
            'riwayat_upload' => $dataset->uploads()
                ->where('tipe_data', $adalahCleansing ? '=' : '!=', 'cleansing')
                ->get(),
            'data' => $fitur,
            'bbox' => $bbox,
            'total_fitur' => $totalFitur,
            'total_titik' => $dataset->titik()->where('tipe_data', $tipeData)->count(),
            // Rincian titik overlap/gap per cara perbaikan (manual/otomatis) — dipakai
            // chevron di kartu "Rincian Anomali per Jenis" (ImporData.jsx).
            'rincian_titik' => ShpFeature::rekapOverlapGapKeterangan(
                $this->relasiFiturUntuk($dataset, $tipeData)->getQuery()
            ),
            // Rincian bidang tidak tepat: sistematik / non-sistematik (dari keterangan).
            'rincian_bidang_tdk_tepat' => ShpFeature::rekapSifatBidTdkTepat(
                $this->relasiFiturUntuk($dataset, $tipeData)->getQuery()
            ),
            'total_vektor' => $dataset->vektor()->where('tipe_data', $tipeData)->count(),
            'jumlah_ditampilkan' => $fitur->count(),
            'halaman' => $halaman,
            'anomali_per_jenis' => $anomaliPerJenis,
            'tipe_data' => $tipeData,
            'sumber' => $adalahCleansing ? 'cleansing' : 'standar',
            'cql_filter' => "dataset_id={$dataset->id}",
            // Echo balik kategori (`jenis_anomali`) yang direquest — dipakai
            // frontend (ImporData.jsx) sebagai penanda sinkronisasi, sama
            // seperti 'kategori_terpilih' di PetaController::layers().
            'kategori_terpilih' => $kategoriTerpilih,
            'geoserver' => [
                'base_url' => rtrim(config('geoserver.base_url'), '/'),
                'workspace' => config('geoserver.workspace'),
                'layer_qualified' => config('geoserver.workspace').':'.$layerBidang,

                'sld_body' => AnomaliSldBuilder::build($layerBidang, $kategoriTerpilih),
            ],
            // Layer validasi TIDAK ikut ditampilkan di tampilan Data Cleansing.
            'geoserver_validasi' => $adalahCleansing ? null : [
                'base_url' => rtrim(config('geoserver.base_url'), '/'),
                'workspace' => config('geoserver.workspace'),
                'layer_qualified' => config('geoserver.workspace').':'.config('geoserver.layer_validasi'),
                'sld_body' => AnomaliSldBuilder::build(config('geoserver.layer_validasi'), $kategoriTerpilih),
            ],
            // Layer titik pendukung (shp_titik) untuk project ini — SLD & legenda dari
            // TitikSldBuilder. cql_filter sudah mengunci dataset + tipe_data user.
            'geoserver_titik' => [
                'base_url' => rtrim(config('geoserver.base_url'), '/'),
                'workspace' => config('geoserver.workspace'),
                'layer_qualified' => config('geoserver.workspace').':'.config('geoserver.layer_titik'),
                'sld_body' => TitikSldBuilder::build(config('geoserver.layer_titik')),
                'cql_filter' => "dataset_id={$dataset->id} AND tipe_data='{$tipeData}'",
                'legend' => collect(TitikSldBuilder::JENIS)
                    ->map(fn ($d, $kode) => ['key' => $kode, 'label' => $d['label'], 'warna' => $d['warna']])
                    ->values(),
            ],
            // Layer vektor pendukung (shp_vektor: garis) untuk project ini — SLD & legenda
            // dari VektorSldBuilder. cql_filter mengunci dataset + tipe_data user.
            'geoserver_vektor' => [
                'base_url' => rtrim(config('geoserver.base_url'), '/'),
                'workspace' => config('geoserver.workspace'),
                'layer_qualified' => config('geoserver.workspace').':'.config('geoserver.layer_vektor'),
                'sld_body' => VektorSldBuilder::build(config('geoserver.layer_vektor')),
                'cql_filter' => "dataset_id={$dataset->id} AND tipe_data='{$tipeData}'",
                'legend' => [
                    ['key' => 'vektor', 'label' => VektorSldBuilder::LABEL, 'warna' => VektorSldBuilder::WARNA],
                ],
            ],
        ]);
    }

    /**
     * Unduh shapefile (.zip) untuk satu upload.
     *
     * Dua jalur:
     *  1. Upload LAMA yang zip aslinya masih tersimpan (path_zip terisi) ->
     *     file asli disajikan apa adanya dari storage.
     *  2. Upload BARU (path_zip null, zip tidak disimpan permanen supaya
     *     storage tidak penuh) -> shapefile DISUSUN ULANG oleh GeoServer
     *     (WFS outputFormat=SHAPE-ZIP) dari data di database, difilter
     *     upload_id sehingga hanya data upload ini yang terunduh, lalu
     *     di-stream lewat Laravel (browser tidak pernah menyentuh GeoServer
     *     langsung; tidak ada file yang ditulis ke disk server).
     *
     * Akses dibatasi ke kantah milik user (admin boleh semua), sama seperti
     * endpoint impor lainnya.
     */
    public function download(Request $request, ShpUpload $upload)
    {
        $upload->loadMissing('dataset');
        if ($upload->dataset) {
            $this->tolakJikaBukanKantahSendiri($request, $upload->dataset);
        }

        // Unduhan vektor (garis) tidak disediakan — data 1 juta+ baris terlalu berat diekspor.
        if (($upload->jenis_geometri ?? null) === 'line') {
            return response()->json(['message' => 'Unduhan data vektor tidak tersedia.'], 422);
        }

        // Zip asli hanya dipakai kalau memang masih ada di storage. Kalau path_zip
        // kosong ATAU berkasnya sudah hilang, shapefile disusun ulang dari GeoServer.
        if ($upload->path_zip && Storage::disk('local')->exists($upload->path_zip)) {
            return Storage::disk('local')->download($upload->path_zip, $upload->nama_file_asli);
        }

        return $this->unduhUploadDariGeoServer($upload);
    }

    /**
     * Kolom yang TIDAK ikut diekspor ke shapefile: kolom internal aplikasi
     * (relasi, timestamp), hasil hitung deteksi anomali, dan kolom JSON
     * (tidak cocok untuk format .dbf).
     */
    private const KOLOM_EKSPOR_DIKECUALIKAN = [
        'dataset_id', 'upload_id', 'tipe_data', 'created_at', 'updated_at',
        'atribut_lain', 'jenis_anomali', 'status_anomali', 'tingkat_keparahan',
        'jumlah_vertex', 'center_lat', 'center_lng', 'selisih_luas', 'selisih_persen',
    ];

    /** Menentukan layer GeoServer + tabel sumber untuk upload ini: [target_publisher, layer_key, tabel, id_dari_shp]. */
    private function targetEksporGeoServer(string $jenisGeometri, string $tipeData): array
    {
        return match ($jenisGeometri) {
            'point' => ['titik', 'layer_titik', 'shp_titik', false],
            'line' => ['vektor', 'layer_vektor', 'shp_vektor', false],
            default => match ($tipeData) {
                'validator' => ['validasi', 'layer_validasi', 'shp_features_validasi', true],
                'cleansing' => ['cleansing', 'layer_persil_cleansing', 'shp_persil_cleansing', true],
                default => ['asli', 'layer', 'shp_features', true],
            },
        };
    }

    /**
     * Unduh shapefile (.zip) SATU jenis data (bidang / titik) milik SATU project
     * sekaligus — langsung dari GeoServer, tanpa menyimpan file apa pun di server.
     * Jenis data mengikuti jalur user (checker/validator).
     *
     * GET /impor/dataset/{kode}/unduh/{jenis}   jenis = bidang | titik
     */
    public function unduhDataset(Request $request, string $kode, string $jenis)
    {
        $jenisGeometri = ['bidang' => 'polygon', 'titik' => 'point'][$jenis] ?? null;
        if (! $jenisGeometri) {
            return response()->json(['message' => "Jenis data '{$jenis}' tidak dikenal. Gunakan bidang atau titik."], 422);
        }

        $dataset = ShpDataset::where('kode', $kode)->firstOrFail();
        $this->tolakJikaBukanKantahSendiri($request, $dataset);

        $tipeData = $this->tipeDataDaftar($request);
        [, $layerKey, $tabel, $idDariShp] = $this->targetEksporGeoServer($jenisGeometri, $tipeData);

        // Kolom tipe_data hanya ada di tabel titik (bidang validator memakai tabel
        // terpisah, jadi filternya cukup dataset_id).
        $cql = 'dataset_id='.(int) $dataset->id;
        if ($tabel === 'shp_titik') {
            $cql .= " AND tipe_data='{$tipeData}'";
        }

        return $this->unduhDariGeoServer($layerKey, $tabel, $idDariShp, $cql, "{$dataset->kode}_{$jenis}.zip");
    }

    /** Unduh shapefile untuk satu upload (riwayat upload). */
    private function unduhUploadDariGeoServer(ShpUpload $upload)
    {
        [, $layerKey, $tabel, $idDariShp] = $this->targetEksporGeoServer(
            $upload->jenis_geometri ?: 'polygon',
            (string) $upload->tipe_data
        );

        $nama = preg_replace('/\.(zip|gpkg)$/i', '', $upload->nama_file_asli ?: 'upload-'.$upload->id).'_export.zip';

        // Filter dibentuk di server dan hanya memakai id upload bertipe integer.
        return $this->unduhDariGeoServer($layerKey, $tabel, $idDariShp, 'upload_id='.(int) $upload->id, $nama);
    }

    /** Daftar kolom yang boleh masuk ke .dbf, dari daftar nama kolom mentah. */
    private function kolomEkspor(iterable $kolom, string $tabel, bool $idDariShp): array
    {
        return collect($kolom)
            ->map(fn ($k) => trim((string) $k))
            ->filter()
            ->reject(fn ($k) => in_array($k, self::KOLOM_EKSPOR_DIKECUALIKAN, true) || str_starts_with($k, 'anomali_'))
            ->reject(fn ($k) => $k === 'id' && ! $idDariShp)
            ->when($tabel === 'shp_titik', fn ($c) => $c->reject(fn ($k) => in_array($k, ['lat', 'lng'], true)))
            ->values()
            ->all();
    }

    /**
     * Meminta WFS GetFeature (SHAPE-ZIP) ke GeoServer dan men-stream hasilnya
     * ke browser lewat Laravel. Tidak ada file yang ditulis ke disk server.
     *
     * TIDAK mengubah apa pun di GeoServer. Kalau layer menolak karena daftar
     * kolomnya tertinggal dari database (mis. kolom di-rename lewat migrasi),
     * permintaan diulang dengan kolom yang dikenal GeoServer.
     */
    private function unduhDariGeoServer(string $layerKey, string $tabel, bool $idDariShp, string $cql, string $namaZip)
    {
        $query = [
            'service' => 'WFS',
            'version' => '1.0.0',
            'request' => 'GetFeature',
            'typeName' => config('geoserver.workspace').':'.config("geoserver.{$layerKey}"),
            'outputFormat' => 'SHAPE-ZIP',
            'CQL_FILTER' => $cql,
            'propertyName' => implode(',', $this->kolomEkspor(Schema::getColumnListing($tabel), $tabel, $idDariShp)),
        ];

        $minta = fn (array $q) => Http::withBasicAuth((string) config('geoserver.username'), (string) config('geoserver.password'))
            ->withOptions(['stream' => true])
            ->timeout(600)
            ->get(rtrim((string) config('geoserver.base_url'), '/').'/ows', $q);

        $adalahZip = function ($r) {
            $tipe = strtolower((string) $r->header('Content-Type'));

            return $r->successful() && (str_contains($tipe, 'zip') || str_contains($tipe, 'octet-stream'));
        };

        try {
            $resp = $minta($query);

            if (! $adalahZip($resp)) {
                if (preg_match('/possible propertyName values are:\s*\[(.*?)\]/s', $resp->body(), $m)) {
                    $dikenal = $this->kolomEkspor(explode(',', $m[1]), $tabel, $idDariShp);
                    if ($dikenal) {
                        Log::warning('Unduh SHP: mengulang dengan kolom yang dikenal GeoServer', ['layer' => $query['typeName'], 'kolom' => $dikenal]);
                        $query['propertyName'] = implode(',', $dikenal);
                        $resp = $minta($query);
                    }
                }
            }
        } catch (ConnectionException $e) {
            Log::warning('Unduh SHP: GeoServer tidak terhubung / timeout', ['url' => config('geoserver.base_url'), 'error' => $e->getMessage()]);

            $detail = mb_substr($e->getMessage(), 0, 250);
            $sebab = str_contains($detail, 'cURL error 28') || str_contains(strtolower($detail), 'timed out')
                ? 'GeoServer hidup tapi terlalu lama merespons (timeout) — kemungkinan sedang sibuk/kehabisan memori, coba restart GeoServer.'
                : 'Laravel tidak bisa terhubung ke GeoServer — kemungkinan GeoServer mati atau GEOSERVER_URL salah.';

            return response()->json(['message' => $sebab.' ('.config('geoserver.base_url').') Detail: '.$detail], 502);
        }

        if (! $adalahZip($resp)) {
            // GeoServer kadang membalas HTTP 200 berisi XML error (mis. layer belum dipublish).
            $detail = trim(strip_tags(mb_substr($resp->body(), 0, 600)));
            Log::warning('Unduh SHP: GeoServer gagal', ['status' => $resp->status(), 'content_type' => $resp->header('Content-Type'), 'query' => $query, 'body' => $detail]);

            return response()->json(['message' => "GeoServer membalas HTTP {$resp->status()}: {$detail}"], 502);
        }

        $body = $resp->toPsrResponse()->getBody();

        return response()->streamDownload(function () use ($body) {
            while (! $body->eof()) {
                echo $body->read(65536);
            }
        }, $namaZip, ['Content-Type' => 'application/zip']);
    }

    /** Hapus satu dataset (kategori) beserta seluruh upload & fiturnya. */
    public function destroy(Request $request, string $kode): JsonResponse
    {
        $dataset = ShpDataset::where('kode', $kode)->firstOrFail();
        $this->tolakJikaBukanKantahSendiri($request, $dataset);

        // Tampilan Data Cleansing: hapus HANYA data di shp_persil_cleansing (+ riwayat upload
        // cleansing). Data standar project ini tidak disentuh.
        if ($this->tipeDataDaftar($request) === 'cleansing') {
            $hasil = $this->hapusJalurUser($dataset, 'cleansing');

            return response()->json([
                'message' => "Data cleansing project \"{$dataset->kode}\" dihapus ({$hasil['bidang']} bidang).",
                'ringkasan' => $hasil,
            ]);
        }

        // Tampilan standar, tetapi project ini juga punya data cleansing: hapus semua data
        // standar saja, data cleansing dan baris project dipertahankan.
        if ($dataset->persilCleansing()->exists()) {
            foreach (['checker', 'validator'] as $jalur) {
                $this->hapusJalurUser($dataset, $jalur);
            }

            return response()->json(['message' => 'Data Sebelum Cleansing dihapus; data cleansing project ini tetap ada.']);
        }

        foreach ($dataset->uploads as $upload) {
            if ($upload->path_zip) {
                Storage::disk('local')->delete($upload->path_zip);
            }
        }
        $dataset->delete();

        return response()->json(['message' => 'Dataset berhasil dihapus.']);
    }

    /**
     * Hapus data BANYAK project sekaligus, HANYA di jalur data user yang login:
     *  - user checker   -> bidang di shp_features + titik/vektor/upload ber-tipe_data 'checker'
     *  - user validator -> bidang di shp_features_validasi + titik/vektor/upload ber-tipe_data 'validator'
     * Data jalur lainnya (milik tipe user yang berbeda) TIDAK disentuh. Baris project
     * (shp_datasets) baru ikut dihapus bila sudah tidak punya data apa pun di kedua jalur.
     *
     * Body JSON: { "kode": ["bekasi_a", ...] }  (maks 2000).
     * Isolasi kantah: user kantah hanya boleh project milik kantah-nya. Bila ada satu kode
     * yang bukan miliknya, SELURUH permintaan ditolak (403) dan tidak ada yang terhapus.
     */
    public function destroyBanyak(Request $request): JsonResponse
    {
        $validator = Validator::make($request->all(), [
            'kode' => ['required', 'array', 'min:1', 'max:2000'],
            'kode.*' => ['required', 'string', 'max:60', 'distinct'],
        ]);

        if ($validator->fails()) {
            return response()->json(['message' => 'Data tidak valid', 'errors' => $validator->errors()], 422);
        }

        @set_time_limit(0);

        // `sumber=cleansing` -> hanya data shp_persil_cleansing yang dihapus.
        $tipeData = $this->tipeDataDaftar($request);
        $daftarKode = $request->input('kode');
        $datasets = ShpDataset::whereIn('kode', $daftarKode)->get();

        // Validasi hak akses SEBELUM ada yang dihapus.
        foreach ($datasets as $dataset) {
            $this->tolakJikaBukanKantahSendiri($request, $dataset);
        }

        $ringkas = ['project' => 0, 'bidang' => 0, 'titik' => 0, 'vektor' => 0, 'upload' => 0, 'project_dihapus' => 0];
        $gagal = [];

        foreach ($datasets as $dataset) {
            try {
                $hasil = $this->hapusJalurUser($dataset, $tipeData);
                foreach (['bidang', 'titik', 'vektor', 'upload'] as $k) {
                    $ringkas[$k] += $hasil[$k];
                }
                $ringkas['project']++;
                if ($hasil['project_dihapus']) {
                    $ringkas['project_dihapus']++;
                }
            } catch (\Throwable $e) {
                Log::warning('Gagal hapus data dataset '.$dataset->kode.': '.$e->getMessage());
                $gagal[] = $dataset->kode;
            }
        }

        $tidakDitemukan = array_values(array_diff($daftarKode, $datasets->pluck('kode')->all()));

        return response()->json([
            'message' => "{$ringkas['project']} project dibersihkan (data {$tipeData}): "
                ."{$ringkas['bidang']} bidang, {$ringkas['titik']} titik, {$ringkas['vektor']} vektor."
                .(count($gagal) ? ' '.count($gagal).' project gagal.' : ''),
            'tipe_data' => $tipeData,
            'ringkasan' => $ringkas,
            'gagal' => $gagal,
            'tidak_ditemukan' => $tidakDitemukan,
        ], count($gagal) ? 207 : 200);
    }

    /**
     * Hapus semua data satu project pada SATU jalur (checker/validator) saja, lalu segarkan
     * ringkasan project; project dihapus total hanya bila kedua jalur sudah kosong.
     *
     * @return array{bidang:int,titik:int,vektor:int,upload:int,project_dihapus:bool}
     */
    private function hapusJalurUser(ShpDataset $dataset, string $tipeData): array
    {
        return DB::transaction(function () use ($dataset, $tipeData) {
            $bidang = $this->relasiFiturUntuk($dataset, $tipeData)->delete();
            $titik = ShpTitik::where('dataset_id', $dataset->id)->where('tipe_data', $tipeData)->delete();
            $vektor = ShpVektor::where('dataset_id', $dataset->id)->where('tipe_data', $tipeData)->delete();

            $jumlahUpload = 0;
            foreach ($dataset->uploads()->where('tipe_data', $tipeData)->get() as $upload) {
                if ($upload->path_zip) {
                    Storage::disk('local')->delete($upload->path_zip);
                }
                $upload->delete();
                $jumlahUpload++;
            }

            $kosong = ! $dataset->features()->exists()
                && ! $dataset->featuresValidasi()->exists()
                && ! $dataset->persilCleansing()->exists()
                && ! $dataset->titik()->exists()
                && ! $dataset->vektor()->exists()
                && ! $dataset->uploads()->exists();

            if ($kosong) {
                $dataset->delete();
            } else {
                $dataset->segarkanRingkasan();
            }

            return [
                'bidang' => $bidang, 'titik' => $titik, 'vektor' => $vektor,
                'upload' => $jumlahUpload, 'project_dihapus' => $kosong,
            ];
        });
    }

    /**
     * Hapus HANYA titik (POINT) satu project — bidang & vektor tidak disentuh.
     * Riwayat upload bertipe titik ikut dihapus, jadi file titik yang sama bisa diunggah
     * ulang (impor titik menolak ANOMALI_ID yang sudah tersimpan).
     */
    public function hapusTitik(Request $request, string $kode): JsonResponse
    {
        return $this->hapusPendukung($request, $kode, 'point', ShpTitik::class, 'titik');
    }

    /** Hapus HANYA vektor (LINE) satu project — bidang & titik tidak disentuh. */
    public function hapusVektor(Request $request, string $kode): JsonResponse
    {
        return $this->hapusPendukung($request, $kode, 'line', ShpVektor::class, 'vektor');
    }

    /**
     * Dasar hapus data pendukung (titik/vektor) satu project, untuk jalur data user yang
     * login (checker / validator) saja, beserta riwayat upload sejenis. Hak akses sama
     * dengan hapus project: user kantah hanya boleh di project kantah-nya.
     */
    private function hapusPendukung(Request $request, string $kode, string $jenisGeometri, string $modelClass, string $label): JsonResponse
    {
        $dataset = ShpDataset::where('kode', $kode)->firstOrFail();
        $this->tolakJikaBukanKantahSendiri($request, $dataset);

        $tipeData = $this->tipeDataDaftar($request);

        $jumlah = DB::transaction(function () use ($dataset, $tipeData, $jenisGeometri, $modelClass) {
            $jumlah = $modelClass::where('dataset_id', $dataset->id)
                ->where('tipe_data', $tipeData)
                ->delete();

            $uploads = $dataset->uploads()
                ->where('tipe_data', $tipeData)
                ->where('jenis_geometri', $jenisGeometri)
                ->get();
            foreach ($uploads as $upload) {
                if ($upload->path_zip) {
                    Storage::disk('local')->delete($upload->path_zip);
                }
                $upload->delete();
            }

            return $jumlah;
        });

        return response()->json([
            'message' => "{$jumlah} {$label} berhasil dihapus.",
            'jumlah_dihapus' => $jumlah,
        ]);
    }

    public function bersihkanTemp(): JsonResponse
    {
        Artisan::call('shp:bersihkan-temp', ['--semua' => true]);

        return response()->json(['message' => Artisan::output()]);
    }

    /** Membatasi query dataset ke kantah_id milik user, kecuali user adalah admin (lihat semua). */
    private function batasiKeKantahSendiri($query, Request $request): void
    {
        $user = $request->user();
        if ($user && ! $user->isAdmin()) {
            $query->where('kantah_id', $user->kantah_id);
        }
    }

    /** Melempar 403 kalau dataset ini bukan milik kantah user yang sedang login (dan user bukan admin). */
    private function tolakJikaBukanKantahSendiri(Request $request, ShpDataset $dataset): void
    {
        $user = $request->user();
        if ($user && ! $user->isAdmin() && $dataset->kantah_id !== $user->kantah_id) {
            abort(403, 'Anda tidak punya akses ke project/kategori ini.');
        }
    }
}
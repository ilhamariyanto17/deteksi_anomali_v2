<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\ShpDataset;
use App\Models\ShpFeature;
use App\Services\PerbandinganDataLamaService;
use App\Support\AnomaliSldBuilder;
use App\Support\ShpImportService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;

/**
 * Menu "Perbandingan Data Sebelum Cleansing": membandingkan data SEBELUM cleansing dengan data
 * SESUDAH cleansing (hasil impor tujuan "Data Cleansing", tabel shp_persil_cleansing) milik satu project.
 *
 * Sumber data sebelum cleansing:
 *  - default: data SHP project itu sendiri (shp_features) — disalin sementara, TANPA unggah
 *    (POST /pembanding/dari-project);
 *  - bila project belum punya data sebelum cleansing: unggah SHP-nya (POST /pembanding/upload),
 *    disimpan SEMENTARA berkode token.
 *
 * Hasil: peta kiri-kanan dan rekap 7 jenis anomali (diperbaiki / masih anomali / anomali baru).
 *
 * - shp_features dan shp_persil_cleansing TIDAK diubah sama sekali (hanya dibaca).
 * - Data sisi "sebelum cleansing" (shp_features_pembanding + pembanding_hasil + pembanding_sesi)
 *   otomatis dihapus TTL_MENIT (120 menit = 2 jam) setelah dibuat oleh command terjadwal
 *   pembanding:bersihkan. Bisa juga dihapus lebih awal lewat DELETE /pembanding/{token}
 *   (maks. MAKS_RIWAYAT perbandingan aktif per pengguna).
 * - Isolasi per kantah sama seperti modul Impor SHP: user non-admin hanya boleh
 *   memakai project milik kantah-nya, dan hanya bisa membuka token miliknya.
 */
class PerbandinganDataLamaController extends Controller
{
    /** Jumlah maksimum perbandingan aktif (belum kedaluwarsa) per pengguna. */
    private const MAKS_RIWAYAT = 10;

    /** Lama data pembanding disimpan setelah diunggah: 120 menit (2 jam), lalu terhapus otomatis. */
    private const TTL_MENIT = 120;

    public function __construct(
        private ShpImportService $impor,
        private PerbandinganDataLamaService $service
    ) {
    }

    /**
     * Daftar project yang boleh dipilih. Tiap project membawa jumlah data sebelum cleansing
     * (shp_features) dan data cleansing (shp_persil_cleansing) supaya frontend tahu apakah
     * perbandingan bisa langsung jalan, perlu unggah SHP, atau belum punya data cleansing.
     */
    public function project(Request $request): JsonResponse
    {
        $user = $request->user();
        $query = ShpDataset::query()->withCount(['features', 'persilCleansing'])->orderBy('nama');
        if (! $user->isAdmin()) {
            $query->where('kantah_id', $user->kantah_id);
        }

        $data = $query->get()
            ->filter(fn (ShpDataset $d) => $d->features_count > 0 || $d->persil_cleansing_count > 0)
            ->map(fn (ShpDataset $d) => [
                'id' => $d->id,
                'kode' => $d->kode,
                'nama' => $d->nama,
                'wilayah' => $d->wilayah,
                'total_bidang' => $d->features_count, // data sebelum cleansing (SHP project)
                'total_sebelum' => $d->features_count,
                'total_cleansing' => $d->persil_cleansing_count,
                'ada_sebelum' => $d->features_count > 0,
                'ada_cleansing' => $d->persil_cleansing_count > 0,
            ])
            ->values();

        return response()->json(['data' => $data]);
    }

    /**
     * Riwayat perbandingan tersimpan (SHP data sebelum cleansing yang pernah diunggah) yang boleh
     * dilihat user: admin melihat semua, selain admin hanya milik kantah-nya.
     */
    public function riwayat(Request $request): JsonResponse
    {
        $user = $request->user();

        $query = DB::table('pembanding_sesi as s')
            ->leftJoin('shp_datasets as d', 'd.id', '=', 's.dataset_id')
            ->leftJoin('shp_datasets as ds', 'ds.id', '=', 's.dataset_sebelum_id')
            ->leftJoin('users as u', 'u.id', '=', 's.user_id')
            ->where('s.kedaluwarsa_pada', '>', now())
            ->orderByDesc('s.diunggah_pada')
            ->select(
                's.token', 's.nama_file', 's.sumber_lama', 's.token_sesudah', 's.dataset_id', 's.dataset_sebelum_id', 's.user_id', 's.jumlah_fitur', 's.jumlah_anomali',
                's.diunggah_pada', 's.kedaluwarsa_pada', 'd.nama as project_nama', 'd.kode as project_kode', 'ds.nama as sebelum_nama', 'ds.kode as sebelum_kode', 'u.name as pengunggah'
            );
        if (! $user->isAdmin()) {
            $query->where('s.kantah_id', $user->kantah_id);
        }
        $baris = $query->get();

        $hasil = $baris->isEmpty() ? collect() : DB::table('pembanding_hasil')
            ->whereIn('token', $baris->pluck('token')->all())
            ->groupBy('token')
            ->selectRaw("token,
                COUNT(*) FILTER (WHERE sa_lama = 'anomali') AS anomali_lama,
                COUNT(*) FILTER (WHERE sa_baru = 'anomali') AS anomali_baru,
                COUNT(*) FILTER (WHERE bid IS NOT NULL) AS total_baru")
            ->get()
            ->keyBy('token');

        $data = $baris->map(function ($r) use ($hasil, $user) {
            $h = $hasil->get($r->token);

            return [
                'token' => $r->token,
                'nama_file' => $r->nama_file,
                'sumber_lama' => $r->sumber_lama ?? 'unggahan',
                'sumber_baru' => $r->token_sesudah ? 'unggahan' : 'cleansing',
                'project' => $r->project_nama ? ['id' => (int) $r->dataset_id, 'kode' => $r->project_kode, 'nama' => $r->project_nama] : null,
                'project_sebelum' => $r->sebelum_nama ? ['id' => (int) $r->dataset_sebelum_id, 'kode' => $r->sebelum_kode, 'nama' => $r->sebelum_nama] : null,
                'jumlah_fitur' => (int) $r->jumlah_fitur,
                'jumlah_anomali' => (int) $r->jumlah_anomali,
                'diunggah_pada' => $r->diunggah_pada ? \Illuminate\Support\Carbon::parse($r->diunggah_pada)->toIso8601String() : null,
                'kedaluwarsa_pada' => $r->kedaluwarsa_pada ? \Illuminate\Support\Carbon::parse($r->kedaluwarsa_pada)->toIso8601String() : null,
                'pengunggah' => $r->pengunggah,
                'milik_sendiri' => (int) $r->user_id === (int) $user->id,
                'bisa_hapus' => $user->isAdmin() || $r->user_id === null || (int) $r->user_id === (int) $user->id,
                'sudah_dibandingkan' => $h !== null,
                'anomali_lama' => $h ? (int) $h->anomali_lama : null,
                'anomali_baru' => $h ? (int) $h->anomali_baru : null,
                'total_baru' => $h ? (int) $h->total_baru : null,
            ];
        })->values();

        return response()->json([
            'data' => $data,
            'meta' => [
                'batas' => self::MAKS_RIWAYAT,
                'terpakai' => DB::table('pembanding_sesi')->where('user_id', $user->id)->where('kedaluwarsa_pada', '>', now())->count(),
                'ttl_menit' => self::TTL_MENIT,
            ],
        ]);
    }

    /**
     * Unggah SHP data sebelum cleansing untuk satu project — dipakai bila project belum punya data
     * sebelum cleansing di sistem. Tampil di riwayat selama 120 menit lalu terhapus otomatis.
     */
    public function upload(Request $request): JsonResponse
    {
        $validator = Validator::make($request->all(), [
            // Project data cleansing (sisi sesudah). Kosong bila SHP/GeoPackage sesudah cleansing diunggah (file_sesudah).
            'dataset_id' => ['nullable', 'required_without:file_sesudah', 'integer', 'exists:shp_datasets,id'],
            'file' => $this->aturanBerkas(true),
            'file_sesudah' => $this->aturanBerkas(false), // SHP/GeoPackage sesudah cleansing, bila belum ada data cleansing di sistem
        ]);
        if ($validator->fails()) {
            return response()->json(['message' => 'Data tidak valid', 'errors' => $validator->errors()], 422);
        }

        // dataset_id = project data SESUDAH cleansing (shp_persil_cleansing); SHP yang diunggah = data sebelum cleansing.
        $user = $request->user();
        $sesudahUnggah = $request->hasFile('file_sesudah');
        $dataset = $sesudahUnggah ? null : ShpDataset::findOrFail($request->integer('dataset_id'));
        if ($dataset) {
            $this->tolakJikaBukanKantahSendiri($request, $dataset);
        }
        $kantahId = $dataset ? $dataset->kantah_id : $user->kantah_id;
        $datasetUnggah = $dataset ?? $this->datasetTanpaProject(); // tanpa project: dataset_id = 0
        if ($pesan = $this->pesanBelumSiap(null, $dataset, $user->id, $sesudahUnggah)) {
            return response()->json(['message' => $pesan], 422);
        }

        $token = Str::random(40);
        $tokenSesudah = $sesudahUnggah ? Str::random(40) : null;
        $kedaluwarsa = now()->addMinutes(self::TTL_MENIT);

        try {
            $hasil = $this->impor->prosesPembanding(
                $datasetUnggah,
                $request->file('file'),
                $token,
                $kantahId,
                $kedaluwarsa
            );
        } catch (\Throwable $e) {
            return response()->json(['message' => 'Gagal memproses file SHP pembanding: '.$e->getMessage()], 422);
        }

        if ($tokenSesudah) {
            try {
                $this->impor->prosesPembanding($datasetUnggah, $request->file('file_sesudah'), $tokenSesudah, $kantahId, $kedaluwarsa);
            } catch (\Throwable $e) {
                $this->service->hapus($token, $tokenSesudah);

                return response()->json(['message' => 'Gagal memproses file SHP sesudah cleansing: '.$e->getMessage()], 422);
            }
        }

        $sesi = [
            'token' => $token,
            'dataset_id' => $dataset?->id ?? 0,
            'user_id' => $user->id,
            'nama_file' => $request->file('file')->getClientOriginalName(),
            'sumber_lama' => 'unggahan',
            'sumber_baru' => $tokenSesudah ? 'unggahan' : 'cleansing',
            'jumlah_fitur' => $hasil['jumlah_fitur'],
            'jumlah_anomali' => $hasil['jumlah_anomali'],
            'diunggah_pada' => now()->toIso8601String(),
            'kedaluwarsa_pada' => $kedaluwarsa->toIso8601String(),
        ];

        try {
            DB::table('pembanding_sesi')->insert([
                'token' => $token,
                'user_id' => $user->id,
                'kantah_id' => $kantahId,
                'dataset_id' => $dataset?->id ?? 0,
                'dataset_sebelum_id' => null,
                'nama_file' => mb_substr($sesi['nama_file'], 0, 255),
                'sumber_lama' => 'unggahan',
                'token_sesudah' => $tokenSesudah,
                'jumlah_fitur' => $hasil['jumlah_fitur'],
                'jumlah_anomali' => $hasil['jumlah_anomali'],
                'diunggah_pada' => now(),
                'kedaluwarsa_pada' => $kedaluwarsa,
                'created_at' => now(),
                'updated_at' => now(),
            ]);
        } catch (\Throwable $e) {
            // Jangan tinggalkan data tanpa catatan riwayat.
            $this->service->hapus($token, $tokenSesudah);

            return response()->json(['message' => 'Gagal menyimpan riwayat perbandingan: '.$e->getMessage()], 500);
        }

        return response()->json([
            'message' => 'SHP pembanding berhasil diunggah. Data disimpan sementara selama 2 jam, lalu terhapus otomatis. Klik "Bandingkan" untuk melanjutkan.',
            'sesi' => $sesi,
        ], 201);
    }

    /**
     * Mulai perbandingan memakai data SHP project yang SUDAH ada di sistem (shp_features) sebagai
     * data sebelum cleansing — tanpa unggah. Datanya disalin sementara (TTL sama dengan unggahan).
     */
    public function dariProject(Request $request): JsonResponse
    {
        $validator = Validator::make($request->all(), [
            'dataset_sebelum_id' => ['required', 'integer', 'exists:shp_datasets,id'],
            'dataset_sesudah_id' => ['nullable', 'required_without:file_sesudah', 'integer', 'exists:shp_datasets,id'],
            'file_sesudah' => $this->aturanBerkas(false), // SHP/GeoPackage sesudah cleansing, bila belum ada data cleansing di sistem
        ]);
        if ($validator->fails()) {
            return response()->json(['message' => 'Data tidak valid', 'errors' => $validator->errors()], 422);
        }

        $user = $request->user();
        $sebelum = ShpDataset::findOrFail($request->integer('dataset_sebelum_id'));
        $sesudah = $request->hasFile('file_sesudah') ? null : ShpDataset::findOrFail($request->integer('dataset_sesudah_id'));
        $this->tolakJikaBukanKantahSendiri($request, $sebelum);
        if ($sesudah) {
            $this->tolakJikaBukanKantahSendiri($request, $sesudah);
        }
        $kantahId = ($sesudah ?? $sebelum)->kantah_id;

        $sesudahUnggah = $request->hasFile('file_sesudah');
        if ($pesan = $this->pesanBelumSiap($sebelum, $sesudah, $user->id, $sesudahUnggah)) {
            return response()->json(['message' => $pesan], 422);
        }

        $token = Str::random(40);
        $tokenSesudah = $sesudahUnggah ? Str::random(40) : null;
        $kedaluwarsa = now()->addMinutes(self::TTL_MENIT);
        $namaFile = 'Data SHP project '.$sebelum->nama;

        try {
            $hasil = $this->service->salinDariProject($token, $sebelum->id, $kantahId, $kedaluwarsa);
            if ($tokenSesudah) {
                $this->impor->prosesPembanding($this->datasetTanpaProject(), $request->file('file_sesudah'), $tokenSesudah, $kantahId, $kedaluwarsa);
            }

            DB::table('pembanding_sesi')->insert([
                'token' => $token,
                'user_id' => $user->id,
                'kantah_id' => $kantahId,
                'dataset_id' => $sesudah?->id ?? 0,
                'dataset_sebelum_id' => $sebelum->id,
                'nama_file' => mb_substr($namaFile, 0, 255),
                'sumber_lama' => 'project',
                'token_sesudah' => $tokenSesudah,
                'jumlah_fitur' => $hasil['jumlah_fitur'],
                'jumlah_anomali' => $hasil['jumlah_anomali'],
                'diunggah_pada' => now(),
                'kedaluwarsa_pada' => $kedaluwarsa,
                'created_at' => now(),
                'updated_at' => now(),
            ]);
        } catch (\Throwable $e) {
            $this->service->hapus($token, $tokenSesudah); // jangan tinggalkan salinan tanpa catatan riwayat

            return response()->json(['message' => 'Gagal menyiapkan data sebelum cleansing dari project: '.$e->getMessage()], 500);
        }

        return response()->json([
            'message' => 'Data SHP project terpilih dipakai sebagai data sebelum cleansing (disalin sementara 2 jam). Klik "Bandingkan" untuk melanjutkan.',
            'sesi' => [
                'token' => $token,
                'dataset_id' => $sesudah?->id ?? 0,
                'dataset_sebelum_id' => $sebelum->id,
                'user_id' => $user->id,
                'nama_file' => $namaFile,
                'sumber_lama' => 'project',
                'sumber_baru' => $tokenSesudah ? 'unggahan' : 'cleansing',
                'jumlah_fitur' => $hasil['jumlah_fitur'],
                'jumlah_anomali' => $hasil['jumlah_anomali'],
                'diunggah_pada' => now()->toIso8601String(),
                'kedaluwarsa_pada' => $kedaluwarsa->toIso8601String(),
            ],
        ], 201);
    }

    /** Detail sesi + ringkasan (kalau sudah dibandingkan). */
    public function show(Request $request, string $token): JsonResponse
    {
        $meta = $this->sesiAtauGagal($request, $token);
        $sudah = $this->service->sudahDibandingkan($token);

        return response()->json([
            'sesi' => $meta,
            'sudah_dibandingkan' => $sudah,
            'ringkasan' => $sudah ? $this->service->ringkasan($token) : null,
        ]);
    }

    /** Jalankan (atau ulangi) pencocokan data sebelum cleansing vs data project. */
    public function bandingkan(Request $request, string $token): JsonResponse
    {
        $meta = $this->sesiAtauGagal($request, $token);

        $validator = Validator::make($request->all(), [
            'ambang_geometri' => ['nullable', 'numeric', 'min:0.05', 'max:1'],
            'ambang_ubah' => ['nullable', 'numeric', 'min:0.05', 'max:1'],
        ]);
        if ($validator->fails()) {
            return response()->json(['message' => 'Data tidak valid', 'errors' => $validator->errors()], 422);
        }

        try {
            $pencocokan = $this->service->bandingkan(
                $token,
                $meta['dataset_id'] !== null ? (int) $meta['dataset_id'] : null,
                (float) $request->input('ambang_geometri', 0.5),
                (float) $request->input('ambang_ubah', 0.95),
                $meta['token_sesudah'] ?? null
            );
        } catch (\RuntimeException $e) {
            return response()->json(['message' => $e->getMessage()], 410);
        }

        return response()->json([
            'sesi' => $meta,
            'pencocokan' => $pencocokan,
            'ringkasan' => $this->service->ringkasan($token),
        ]);
    }

    /**
     * Daftar bidang hasil perbandingan. Query: jenis (7 kode), kategori
     * (diperbaiki|masih|baru_muncul|hilang_anomali|baru_tanpa_pasangan|tetap|berubah|hilang|baru),
     * cari (NIB), per_page (maks 100), page.
     */
    public function bidang(Request $request, string $token): JsonResponse
    {
        $this->sesiAtauGagal($request, $token);

        try {
            $query = $this->service->queryHasil(
                $token,
                $request->query('jenis'),
                $request->query('kategori'),
                $request->query('cari')
            );
        } catch (\InvalidArgumentException $e) {
            return response()->json(['message' => $e->getMessage()], 422);
        }

        $perPage = max(1, min(100, (int) $request->query('per_page', 25)));
        $halaman = $query->orderBy('id')->paginate($perPage);
        $label = ShpFeature::LABEL_JENIS_ANOMALI;

        $items = collect($halaman->items())->map(function ($r) use ($label) {
            $daftar = function (string $awalan) use ($r, $label) {
                $out = [];
                foreach (PerbandinganDataLamaService::JENIS as $k) {
                    if ($r->{$awalan.$k}) {
                        $out[] = ['kode' => $k, 'label' => $label[$k] ?? $k];
                    }
                }

                return $out;
            };

            return [
                'lid' => $r->lid,
                'bid' => $r->bid,
                'status' => $r->status,
                'via' => $r->via,
                'iou' => $r->iou !== null ? round((float) $r->iou, 4) : null,
                'nib_lama' => $r->nib_lama,
                'nib_baru' => $r->nib_baru,
                'jenis_lama' => $daftar('l_'),
                'jenis_baru' => $daftar('b_'),
            ];
        });

        return response()->json([
            'data' => $items,
            'meta' => [
                'halaman' => $halaman->currentPage(),
                'per_halaman' => $halaman->perPage(),
                'total' => $halaman->total(),
                'halaman_terakhir' => $halaman->lastPage(),
            ],
        ]);
    }

    /**
     * Konfigurasi peta kiri-kanan: layer WMS GeoServer + CQL_FILTER dasar tiap sisi
     * (kiri = data sebelum cleansing berdasarkan token, kanan = data cleansing
     * shp_persil_cleansing berdasarkan dataset_id) dan extent gabungan keduanya. Frontend menambahkan filter jenis
     * anomali lewat kolom anomali_<kode> = true.
     */
    public function peta(Request $request, string $token): JsonResponse
    {
        $meta = $this->sesiAtauGagal($request, $token);
        $datasetId = $meta['dataset_id'] !== null ? (int) $meta['dataset_id'] : null;

        $extLama = DB::selectOne('SELECT ST_XMin(e) AS x1, ST_YMin(e) AS y1, ST_XMax(e) AS x2, ST_YMax(e) AS y2 FROM (SELECT ST_Extent(geom) AS e FROM shp_features_pembanding WHERE token = ?) t', [$token]);
        $tokenSesudah = $meta['token_sesudah'] ?? null;
        $extBaru = $tokenSesudah
            ? DB::selectOne('SELECT ST_XMin(e) AS x1, ST_YMin(e) AS y1, ST_XMax(e) AS x2, ST_YMax(e) AS y2 FROM (SELECT ST_Extent(geom) AS e FROM shp_features_pembanding WHERE token = ?) t', [$tokenSesudah])
            : DB::selectOne('SELECT ST_XMin(e) AS x1, ST_YMin(e) AS y1, ST_XMax(e) AS x2, ST_YMax(e) AS y2 FROM (SELECT ST_Extent(geom) AS e FROM shp_persil_cleansing WHERE dataset_id = ?) t', [$datasetId]);
        // Sisi sesudah cleansing: SHP unggahan memakai layer pembanding (per token), selain itu layer data cleansing project.
        $layerBaru = $tokenSesudah ? config('geoserver.layer_pembanding') : config('geoserver.layer_persil_cleansing');
        $cqlBaru = $tokenSesudah ? "token='{$tokenSesudah}'" : "dataset_id={$datasetId}";

        $kotak = array_filter([$extLama, $extBaru], fn ($e) => $e && $e->x1 !== null);
        $extent = $kotak ? [
            'min_lng' => min(array_map(fn ($e) => (float) $e->x1, $kotak)),
            'min_lat' => min(array_map(fn ($e) => (float) $e->y1, $kotak)),
            'max_lng' => max(array_map(fn ($e) => (float) $e->x2, $kotak)),
            'max_lat' => max(array_map(fn ($e) => (float) $e->y2, $kotak)),
        ] : null;

        $gs = config('geoserver');

        // Pewarnaan SAMA dengan peta utama (AnomaliSldBuilder): default = anomali merah / sehat hijau;
        // bila satu jenis anomali dipilih = warna jenis itu. Dikirim sebagai sld_body per sisi.
        $sldJenis = fn (string $layer) => collect(PerbandinganDataLamaService::JENIS)
            ->mapWithKeys(fn ($k) => [$k => AnomaliSldBuilder::build($layer, $k)])
            ->all();

        return response()->json([
            'geoserver' => [
                'base_url' => $gs['base_url'],
                'workspace' => $gs['workspace'],
                'lama' => [
                    'layer' => $gs['layer_pembanding'],
                    'cql_dasar' => "token='{$token}'",
                    'sld_default' => AnomaliSldBuilder::build($gs['layer_pembanding']),
                    'sld_jenis' => $sldJenis($gs['layer_pembanding']),
                ],
                'baru' => [
                    'layer' => $layerBaru,
                    'cql_dasar' => $cqlBaru,
                    'sld_default' => AnomaliSldBuilder::build($layerBaru),
                    'sld_jenis' => $sldJenis($layerBaru),
                ],
            ],
            'extent' => $extent,
            'jenis' => array_map(fn ($k) => [
                'kode' => $k,
                'label' => ShpFeature::LABEL_JENIS_ANOMALI[$k] ?? $k,
                'warna' => AnomaliSldBuilder::warnaJenis()[$k] ?? PerbandinganDataLamaService::WARNA[$k] ?? '#64748B',
                'kolom' => ShpFeature::KOLOM_JENIS_ANOMALI[$k],
            ], PerbandinganDataLamaService::JENIS),
        ]);
    }

    /**
     * ID bidang untuk memfilter peta per kategori (mis. hanya yang "diperbaiki"):
     * lid = row_id di data sebelum cleansing, bid = id di data cleansing. Dibatasi 3000 id per
     * sisi; kalau terpotong, `terpotong` = true dan frontend sebaiknya memakai
     * filter jenis saja.
     */
    public function idPeta(Request $request, string $token): JsonResponse
    {
        $this->sesiAtauGagal($request, $token);

        try {
            $hasil = $this->service->idUntukPeta($token, $request->query('jenis'), $request->query('kategori'));
        } catch (\InvalidArgumentException $e) {
            return response()->json(['message' => $e->getMessage()], 422);
        }

        return response()->json($hasil);
    }

    /** Tombol "Hapus": hapus lebih awal data sementara milik token ini. */
    public function destroy(Request $request, string $token): JsonResponse
    {
        $this->sesiAtauGagal($request, $token);

        $user = $request->user();
        $pemilik = DB::table('pembanding_sesi')->where('token', $token)->value('user_id');
        if (! $user->isAdmin() && $pemilik !== null && (int) $pemilik !== (int) $user->id) {
            abort(403, 'Perbandingan ini diunggah pengguna lain; hanya pengunggahnya (atau admin) yang boleh menghapus.');
        }

        $dihapus = $this->service->hapus($token);

        return response()->json(['message' => 'Data perbandingan dihapus.', 'bidang_dihapus' => $dihapus]);
    }

    /**
     * Pastikan token valid, belum kedaluwarsa, dan milik kantah user (admin boleh
     * semua). Sumber kebenarannya baris di shp_features_pembanding; metadata
     * (nama file dkk.) dari pembanding_sesi. Token asing/kedaluwarsa => 404.
     *
     * @return array<string, mixed>
     */
    private function sesiAtauGagal(Request $request, string $token): array
    {
        if (preg_match('/^[A-Za-z0-9]{40}$/', $token) !== 1) {
            abort(404, 'Sesi pembanding tidak ditemukan.');
        }

        $baris = DB::table('shp_features_pembanding')
            ->where('token', $token)
            ->where('kedaluwarsa_pada', '>', now())
            ->selectRaw('MIN(dataset_id) as dataset_id, MIN(kantah_id) as kantah_id, MIN(kedaluwarsa_pada) as kedaluwarsa_pada, COUNT(*) as jumlah')
            ->first();

        if (! $baris || (int) $baris->jumlah === 0) {
            abort(404, 'Sesi pembanding tidak ditemukan atau sudah kedaluwarsa. Unggah ulang SHP data sebelum cleansing.');
        }

        $user = $request->user();
        if (! $user->isAdmin() && (int) $baris->kantah_id !== (int) $user->kantah_id) {
            abort(404, 'Sesi pembanding tidak ditemukan.');
        }

        $meta = DB::table('pembanding_sesi')->where('token', $token)->first();
        // dataset_id = project data SESUDAH cleansing; sumber 'project' juga punya project data SEBELUM cleansing.
        // SHP sesudah cleansing unggahan tidak punya project (dataset_id kosong).
        $idSesudah = ($meta->token_sesudah ?? null) ? null : (int) ($meta->dataset_id ?? $baris->dataset_id);
        $dataset = ShpDataset::find($idSesudah);
        $sebelum = $meta?->dataset_sebelum_id ? ShpDataset::find($meta->dataset_sebelum_id) : null;

        return [
            'token' => $token,
            'nama_file' => $meta->nama_file ?? null,
            'sumber_lama' => $meta->sumber_lama ?? 'unggahan',
            'sumber_baru' => ($meta->token_sesudah ?? null) ? 'unggahan' : 'cleansing',
            'token_sesudah' => $meta->token_sesudah ?? null,
            'jumlah_fitur' => (int) $baris->jumlah,
            'jumlah_cleansing' => ($meta->token_sesudah ?? null)
                ? $this->service->jumlahSesudahUnggahan($meta->token_sesudah)
                : $this->service->jumlahCleansing((int) $idSesudah),
            'jumlah_anomali' => $meta ? (int) $meta->jumlah_anomali : null,
            'diunggah_pada' => $meta?->diunggah_pada ? \Illuminate\Support\Carbon::parse($meta->diunggah_pada)->toIso8601String() : null,
            // Waktu data ini terhapus otomatis (ISO 8601).
            'kedaluwarsa_pada' => \Illuminate\Support\Carbon::parse($baris->kedaluwarsa_pada)->toIso8601String(),
            'dataset_id' => $idSesudah,
            'dataset_sebelum_id' => $sebelum?->id,
            'project_sebelum' => $sebelum ? ['id' => $sebelum->id, 'kode' => $sebelum->kode, 'nama' => $sebelum->nama] : null,
            'project' => $dataset ? ['id' => $dataset->id, 'kode' => $dataset->kode, 'nama' => $dataset->nama] : null,
        ];
    }

    /**
     * Pesan penolakan bila perbandingan belum bisa dimulai, atau null bila siap:
     * project SESUDAH cleansing harus punya data cleansing; bila $sebelum diberikan (sumber SHP project,
     * bukan unggahan), project itu harus punya data sebelum cleansing (shp_features).
     */
    private function pesanBelumSiap(?ShpDataset $sebelum, ?ShpDataset $sesudah, int $userId, bool $sesudahUnggah = false): ?string
    {
        if (! $sesudahUnggah && $sesudah && $this->service->jumlahCleansing($sesudah->id) === 0) {
            return 'Project "'.$sesudah->nama.'" belum punya data cleansing. Impor dulu lewat menu Impor Data dengan tujuan "Data Cleansing", atau unggah SHP data sesudah cleansing di sini.';
        }

        if ($sebelum && $this->service->jumlahSebelumCleansing($sebelum->id) === 0) {
            return 'Project "'.$sebelum->nama.'" belum punya data SHP sebelum cleansing di sistem. Pilih "Unggah SHP" pada data sebelum cleansing.';
        }

        // Perbandingan lama TIDAK digantikan; dibatasi jumlah yang aktif supaya penyimpanan tidak membengkak.
        if (DB::table('pembanding_sesi')->where('user_id', $userId)->where('kedaluwarsa_pada', '>', now())->count() >= self::MAKS_RIWAYAT) {
            return 'Riwayat perbandingan Anda sudah penuh ('.self::MAKS_RIWAYAT.'). Hapus salah satu perbandingan di bagian "Riwayat perbandingan" atau tunggu sampai kedaluwarsa (120 menit setelah dibuat).';
        }

        return null;
    }

    /**
     * Aturan validasi berkas unggahan: .zip (shapefile, atau berisi satu .gpkg) ATAU .gpkg langsung
     * (GeoPackage), maks 1GB — sama seperti Impor Data.
     *
     * @return array<int, mixed>
     */
    private function aturanBerkas(bool $wajib): array
    {
        return [$wajib ? 'required' : 'nullable', 'file', 'max:1048576', function (string $atribut, $berkas, \Closure $gagal) {
            if (! $berkas instanceof \Illuminate\Http\UploadedFile) {
                return;
            }
            $ekstensi = strtolower((string) $berkas->getClientOriginalExtension());
            if ($ekstensi === 'gpkg') {
                if (! \App\Support\GeoPackageReader::adalahGeoPackage((string) $berkas->getRealPath())) {
                    $gagal('Berkas .gpkg bukan GeoPackage yang valid.');
                }

                return;
            }
            if ($ekstensi !== 'zip' || $berkas->guessExtension() !== 'zip') {
                $gagal('File harus berformat .zip (shapefile) atau .gpkg (GeoPackage).');
            }
        }];
    }

    /** Pengganti project untuk data unggahan tanpa project: id 0 (tabel pembanding tidak punya FK ke shp_datasets). */
    private function datasetTanpaProject(): ShpDataset
    {
        $d = new ShpDataset();
        $d->id = 0;

        return $d;
    }

    private function tolakJikaBukanKantahSendiri(Request $request, ShpDataset $dataset): void
    {
        $user = $request->user();
        if ($user && ! $user->isAdmin() && $dataset->kantah_id !== $user->kantah_id) {
            abort(403, 'Anda tidak punya akses ke project ini.');
        }
    }
}

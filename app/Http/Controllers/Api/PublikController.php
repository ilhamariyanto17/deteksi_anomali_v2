<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\KabupatenKota;
use App\Models\Kantah;
use App\Models\KantorBpn;
use App\Models\Provinsi;
use App\Models\ShpDataset;
use App\Models\ShpFeature;
use App\Models\ShpFeatureValidasi;
use App\Models\ValidasiRiwayat;
use App\Models\WilayahProvinsi;
use App\Support\DummyGeoGenerator;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

class PublikController extends Controller
{
    /**
     * Menerjemahkan parameter `tipe` (query string, dari dropdown "Sumber
     * Data" di Beranda publik) ke Eloquent class tabel fitur yang sesuai.
     * Default "checker" (ShpFeature) kalau parameternya kosong/tidak
     * dikenal — supaya publik SELALU melihat data checker dulu (subset
     * data real yang lebih kecil/terverifikasi), baru bisa dipindah ke
     * "validator" (ShpFeatureValidasi) lewat dropdown yang sama, alih-alih
     * gabungan checker+validator sekaligus seperti sebelumnya.
     */
    private function modelFiturUntukTipe(?string $tipe): string
    {
        return $tipe === 'validator' ? ShpFeatureValidasi::class : ShpFeature::class;
    }

    /** Nama relasi di ShpDataset (features/featuresValidasi) yang senada dengan modelFiturUntukTipe() di atas — dipakai whereHas/withCount. */
    private function relasiFiturUntukTipe(?string $tipe): string
    {
        return $tipe === 'validator' ? 'featuresValidasi' : 'features';
    }

    /** Daftar seluruh provinsi untuk marker cluster pada peta Indonesia. */
    public function provinsi(): JsonResponse
    {
        return response()->json(
            Provinsi::orderByDesc('jumlah_kantor')->get()
        );
    }

    /** Daftar kantor BPN, opsional difilter per provinsi (untuk marker saat di-zoom). */
    public function kantor(Request $request): JsonResponse
    {
        $query = KantorBpn::with('provinsi');

        if ($request->filled('provinsi_id')) {
            $query->where('provinsi_id', $request->provinsi_id);
        }

        return response()->json($query->get());
    }

    /**
     * Detail satu kantor BPN beserta sampel bidang tanah & anomali di
     * sekitarnya (di-generate deterministik, tidak disimpan di DB).
     */
    public function kantorShow(int $id): JsonResponse
    {
        $kantor = KantorBpn::with('provinsi')->findOrFail($id);

        $generator = new DummyGeoGenerator(seed: $kantor->id * 7919 + 13);
        $bidang = $generator->generateBidangSekitarKantor($kantor->lat, $kantor->lng, 28);

        $totalAnomali = collect($bidang)->where('status_anomali', 'anomali')->count();

        return response()->json([
            'kantor' => $kantor,
            'ringkasan' => [
                'total_bidang_sampel' => count($bidang),
                'total_anomali_sampel' => $totalAnomali,
            ],
            'bidang' => $bidang,
        ]);
    }

    /** Ringkasan untuk panel "Informasi Deteksi Anomali" pada Beranda publik. */
    public function ringkasan(Request $request): JsonResponse
    {
        $periode = $request->input('periode', 'bulan_ini');

        $data = [
            'bulan_ini' => [
                'label' => 'Bulan Ini', 'total_deteksi' => 7842, 'risiko_tinggi' => 1248,
                'risiko_sedang' => 2316, 'risiko_rendah' => 4278, 'selesai_ditangani' => 3145,
                'top_lokasi' => [
                    ['nama' => 'Kota Bekasi, Jawa Barat', 'jumlah' => 236],
                    ['nama' => 'Kab. Bogor, Jawa Barat', 'jumlah' => 198],
                    ['nama' => 'Kota Surabaya, Jawa Timur', 'jumlah' => 176],
                    ['nama' => 'Kab. Tangerang, Banten', 'jumlah' => 154],
                    ['nama' => 'Kota Medan, Sumatera Utara', 'jumlah' => 143],
                ],
            ],
            'minggu_ini' => [
                'label' => 'Minggu Ini', 'total_deteksi' => 1926, 'risiko_tinggi' => 312,
                'risiko_sedang' => 587, 'risiko_rendah' => 1027, 'selesai_ditangani' => 704,
                'top_lokasi' => [
                    ['nama' => 'Kota Bekasi, Jawa Barat', 'jumlah' => 58],
                    ['nama' => 'Kab. Bogor, Jawa Barat', 'jumlah' => 49],
                    ['nama' => 'Kota Surabaya, Jawa Timur', 'jumlah' => 41],
                    ['nama' => 'Kab. Tangerang, Banten', 'jumlah' => 37],
                    ['nama' => 'Kota Medan, Sumatera Utara', 'jumlah' => 33],
                ],
            ],
            'tahun_ini' => [
                'label' => 'Tahun Ini', 'total_deteksi' => 88420, 'risiko_tinggi' => 14210,
                'risiko_sedang' => 26380, 'risiko_rendah' => 47830, 'selesai_ditangani' => 35760,
                'top_lokasi' => [
                    ['nama' => 'Kota Bekasi, Jawa Barat', 'jumlah' => 2640],
                    ['nama' => 'Kab. Bogor, Jawa Barat', 'jumlah' => 2215],
                    ['nama' => 'Kota Surabaya, Jawa Timur', 'jumlah' => 1978],
                    ['nama' => 'Kab. Tangerang, Banten', 'jumlah' => 1704],
                    ['nama' => 'Kota Medan, Sumatera Utara', 'jumlah' => 1589],
                ],
            ],
        ];

        return response()->json($data[$periode] ?? $data['bulan_ini']);
    }

    /**
     * Daftar SELURUH Kantah (kantor pertanahan) beserta data ASLI (bukan
     * dummy): jumlah project (shp_datasets) miliknya, total bidang tanah, &
     * total anomali — dipakai marker "Peta Sebaran Kantor Pertanahan
     * (Perkantah) BPN" di Beranda publik (lihat komponen
     * PetaSebaranKantah.jsx).
     *
     * Titik (lat/lng) tiap kantah diambil dari wilayah kerja DEFAULT-nya
     * (kabupaten_kota_id, atau provinsi_id kalau kabupaten/kota belum
     * diisi — lihat migrasi add_wilayah_default_to_kantah_table). Kantah
     * yang belum diisi wilayah kerjanya (lat/lng null) tetap dikembalikan
     * (tetap dihitung di "Total Perkantah"/"Total Project") tapi tidak akan
     * digambar sebagai marker oleh frontend.
     *
     * `tipe` (query string, "checker" default | "validator") menyaring
     * project & bidang tanah yang dihitung supaya HANYA dari satu tabel
     * penyimpanan (shp_features / shp_features_validasi) — mengikuti
     * dropdown "Sumber Data" di Beranda publik (lihat modelFiturUntukTipe()
     * di atas). SEBELUMNYA angka di sini selalu gabungan checker+validator
     * (dari kolom cache shp_datasets.total_fitur/total_anomali), sehingga
     * publik tidak bisa memilah mana yang sudah terverifikasi checker saja.
     */
    public function sebaranKantah(Request $request): JsonResponse
    {
        $tipe = $request->input('tipe');
        $relasiFitur = $this->relasiFiturUntukTipe($tipe);
        $modelFitur = $this->modelFiturUntukTipe($tipe);
        $tabelFitur = (new $modelFitur)->getTable();

        $kantah = Kantah::query()
            ->with(['provinsi:id,nama,lat,lng', 'kabupatenKota:id,nama,lat,lng'])
            ->withCount(['datasets as jumlah_project' => fn ($q) => $q->whereHas($relasiFitur)])
            ->orderBy('nama')
            ->get();

        // Total bidang & anomali per kantah — dihitung LANGSUNG dari tabel
        // fitur sesuai tipe yang dipilih (bukan lagi dari kolom cache
        // shp_datasets, yang selalu gabungan keduanya), di-join ke
        // shp_datasets supaya bisa dikelompokkan per kantah_id.
        $agregatDataset = DB::table($tabelFitur)
            ->join('shp_datasets', 'shp_datasets.id', '=', "{$tabelFitur}.dataset_id")
            ->whereNotNull('shp_datasets.kantah_id')
            ->selectRaw("shp_datasets.kantah_id as kantah_id, COUNT(*) as total_bidang, SUM(CASE WHEN {$tabelFitur}.status_anomali = 'anomali' THEN 1 ELSE 0 END) as total_anomali")
            ->groupBy('shp_datasets.kantah_id')
            ->get()
            ->keyBy('kantah_id');

        $data = $kantah->map(function ($k) use ($agregatDataset) {
            $lokasi = $k->kabupatenKota ?? $k->provinsi;
            $agg = $agregatDataset->get($k->id);

            return [
                'id' => $k->id,
                'kode' => $k->kode,
                'nama' => $k->nama,
                'wilayah' => $k->wilayah,
                'lat' => $lokasi?->lat !== null ? (float) $lokasi->lat : null,
                'lng' => $lokasi?->lng !== null ? (float) $lokasi->lng : null,
                'jumlah_project' => (int) $k->jumlah_project,
                'total_bidang' => (int) ($agg->total_bidang ?? 0),
                'total_anomali' => (int) ($agg->total_anomali ?? 0),
            ];
        })->values();

        return response()->json([
            'kantah' => $data,
            'total_perkantah' => $kantah->count(),
            'total_project' => (int) ShpDataset::whereHas($relasiFitur)->count(),
        ]);
    }

    /**
     * Ringkasan "Ringkasan Bidang Tanah" + "Rincian Bidang Anomali" untuk
     * panel kanan Peta Sebaran Kantor — SELURUH Indonesia kalau parameter
     * `kantah_id`/`dataset_id` kosong, di-scope ke SATU kantah begitu
     * marker-nya diklik/di-zoom (lihat PetaSebaranKantah.jsx#onSelectKantah),
     * atau dipersempit lagi ke SATU project begitu salah satu pin project
     * (yang muncul setelah zoom) diklik (lihat #onSelectProject/pilihProject
     * di komponen yang sama). `dataset_id` MENANG kalau keduanya terkirim,
     * karena satu project sudah pasti berada di dalam satu kantah yang sama.
     *
     * Sengaja TIDAK pakai BerandaController::queryGabungan (yang terikat
     * `auth:sanctum` & isolasi kantah user login) — endpoint ini publik,
     * dan cakupannya justru KEBALIKANNYA: nasional secara default, baru
     * dipersempit manual lewat `kantah_id`/`dataset_id` dari peta.
     */
    public function ringkasanBidang(Request $request): JsonResponse
    {
        $kantahId = $request->filled('kantah_id') ? $request->integer('kantah_id') : null;
        $datasetId = $request->filled('dataset_id') ? $request->integer('dataset_id') : null;
        $modelFitur = $this->modelFiturUntukTipe($request->input('tipe'));

        $featureQuery = $modelFitur::query();
        if ($datasetId) {
            $featureQuery->where('dataset_id', $datasetId);
        } elseif ($kantahId) {
            $featureQuery->whereHas('dataset', fn ($q) => $q->where('kantah_id', $kantahId));
        }

        $totalBidang = (clone $featureQuery)->count();
        $totalAnomali = (clone $featureQuery)->where('status_anomali', 'anomali')->count();
        $totalSehat = max(0, $totalBidang - $totalAnomali);

        $pct = fn (int $bagian, int $total) => $total > 0 ? round($bagian / $total * 100, 2) : 0.0;

        $distribusiAnomali = collect(ShpFeature::labelJenisAnomaliDashboard())
            ->map(function ($label, $kode) use ($kantahId, $datasetId, $modelFitur, $totalAnomali, $pct) {
                $kolom = ShpFeature::KOLOM_JENIS_ANOMALI[$kode];
                $jumlah = $this->hitungKolomAnomali($kolom, $kantahId, $modelFitur, $datasetId);

                return [
                    'kode' => $kode,
                    'nama' => $label,
                    'jumlah' => $jumlah,
                    'persentase' => $pct($jumlah, $totalAnomali),
                ];
            })
            ->sortByDesc('jumlah')
            ->values();

        $kantah = $kantahId ? Kantah::find($kantahId) : null;
        $project = $datasetId ? ShpDataset::find($datasetId) : null;

        return response()->json([
            'kantah' => $kantah ? ['id' => $kantah->id, 'kode' => $kantah->kode, 'nama' => $kantah->nama, 'wilayah' => $kantah->wilayah] : null,
            'project' => $project ? ['id' => $project->id, 'kode' => $project->kode, 'nama' => $project->nama, 'wilayah' => $project->wilayah] : null,
            'summary' => [
                'total_bidang' => $totalBidang,
                'total_sehat' => $totalSehat,
                'sehat_pct' => $pct($totalSehat, $totalBidang),
                'total_anomali' => $totalAnomali,
                'anomali_pct' => $pct($totalAnomali, $totalBidang),
            ],
            'distribusi_anomali' => $distribusiAnomali,
            // Dropdown "Bidang Bisa Diperbaiki" (Sistematis / Non-Sistematis)
            // di panel Ringkasan Bidang Tanah — lihat bisaDiperbaikiBreakdown().
            'bisa_diperbaiki' => $this->bisaDiperbaikiBreakdown(
                $featureQuery,
                (int) ($distribusiAnomali->firstWhere('kode', 'bidang_tdk_tepat')['jumlah'] ?? 0),
                $pct
            ),
        ]);
    }

    /**
     * Pecahan BIDANG TIDAK TEPAT menjadi "Sistematis" vs "Non-Sistematis" — kartu
     * "Ringkasan Bidang Tanah" di Beranda publik. SAMA dengan kartu "Anomali Bidang
     * Sistematis / Non Sistematis" di Dashboard admin: dibaca dari kolom `keterangan`
     * bidang tidak tepat lewat ShpFeature::rekapSifatBidTdkTepat() (token "sistematik" /
     * "non-sistematik"; kalau keduanya ada dihitung non-sistematik).
     *
     * Persentase terhadap jumlah bidang tidak tepat ($totalBidTdkTepat). Bidang tidak tepat
     * tanpa keterangan sifat tidak masuk ke salah satunya, jadi sistematis + non-sistematis
     * bisa lebih kecil dari total.
     * (Sebelumnya dibaca dari kolom `tipe_produk` pada SEMUA bidang anomali dan
     * non-sistematis hanya "sisanya" — sehingga tidak cocok dengan Dashboard.)
     */
    private function bisaDiperbaikiBreakdown($featureQuery, int $totalBidTdkTepat, callable $pct): array
    {
        $rekap = ShpFeature::rekapSifatBidTdkTepat($featureQuery);

        return [
            'total' => $totalBidTdkTepat,
            'sistematis' => ['jumlah' => $rekap['sistematik'], 'persentase' => $pct($rekap['sistematik'], $totalBidTdkTepat)],
            'non_sistematis' => ['jumlah' => $rekap['non_sistematik'], 'persentase' => $pct($rekap['non_sistematik'], $totalBidTdkTepat)],
        ];
    }

    /**
     * Jumlah baris ber-kolom boolean anomali TRUE dari SATU tabel fitur saja
     * (sesuai `$modelClass` — checker ATAU validator, mengikuti dropdown
     * "Sumber Data"), opsional discope ke satu kantah (lewat join
     * shp_datasets) atau ke SATU project (`$datasetId`, lebih spesifik,
     * menang kalau keduanya diisi — lihat ringkasanBidang() di atas).
     * SEBELUMNYA selalu menjumlahkan shp_features + shp_features_validasi
     * sekaligus, tidak bisa dipisah per sumber data.
     */
    private function hitungKolomAnomali(string $kolom, ?int $kantahId, string $modelClass, ?int $datasetId = null): int
    {
        $query = $modelClass::query()->where($kolom, true);
        if ($datasetId) {
            $query->where('dataset_id', $datasetId);
        } elseif ($kantahId) {
            $query->whereHas('dataset', fn ($q) => $q->where('kantah_id', $kantahId));
        }

        return $query->count();
    }

    /**
     * Daftar project (dataset) TERBARU — dipakai kartu "Project Terbaru" di
     * bawah peta Beranda publik. Opsional discope ke satu kantah (`kantah_id`)
     * begitu markernya diklik, sama seperti ringkasanBidang() di atas.
     */
    public function projectTerbaru(Request $request): JsonResponse
    {
        $kantahId = $request->filled('kantah_id') ? $request->integer('kantah_id') : null;
        $limit = min(max((int) $request->input('limit', 4), 1), 20);
        $relasiFitur = $this->relasiFiturUntukTipe($request->input('tipe'));

        // Hanya project yang MEMANG punya data di tabel fitur sesuai tipe
        // terpilih (checker/validator) yang ditampilkan — total_bidang/
        // total_anomali dihitung LANGSUNG dari relasi itu (bukan kolom cache
        // shp_datasets.total_fitur, yang gabungan checker+validator).
        $query = ShpDataset::query()
            ->with('kantah:id,nama')
            ->whereHas($relasiFitur)
            ->withCount([
                "{$relasiFitur} as total_bidang",
                "{$relasiFitur} as total_anomali" => fn ($q) => $q->where('status_anomali', 'anomali'),
            ])
            ->latest('created_at');
        if ($kantahId) {
            $query->where('kantah_id', $kantahId);
        }

        $data = $query->limit($limit)->get()->map(fn ($d) => [
            'id' => $d->id,
            'kode' => $d->kode,
            'nama' => $d->nama,
            'kantah_nama' => $d->kantah->nama ?? $d->wilayah ?? '-',
            'wilayah' => $d->wilayah,
            'total_bidang' => (int) $d->total_bidang,
            'total_anomali' => (int) $d->total_anomali,
            'dibuat_pada' => optional($d->created_at)->toIso8601String(),
        ]);

        return response()->json($data);
    }

    /**
     * Titik lokasi (centroid) tiap project MILIK SATU KANTAH — dipakai
     * memunculkan pin project satuan begitu peta di-zoom cukup dekat ke
     * kantah tertentu (lihat PetaSebaranKantah.jsx, sama pola perhitungan
     * centroid-nya dengan PetaController::ringkasanProject(), versi publik
     * tanpa auth & selalu discope ke SATU kantah).
     */
    public function projectMarkers(Request $request): JsonResponse
    {
        $kantahId = $request->integer('kantah_id');
        if (! $kantahId) {
            return response()->json(['data' => []]);
        }

        // Hanya SATU tabel fitur (checker ATAU validator) sesuai dropdown
        // "Sumber Data" — SEBELUMNYA selalu digabung checker+validator jadi
        // satu centroid per project, sekarang mengikuti tipe yang dipilih
        // saja supaya konsisten dengan sebaranKantah()/ringkasanBidang().
        $modelFitur = $this->modelFiturUntukTipe($request->input('tipe'));
        $table = (new $modelFitur)->getTable();

        $rows = ShpDataset::query()
            ->select('shp_datasets.id', 'shp_datasets.kode', 'shp_datasets.nama', 'shp_datasets.wilayah')
            ->selectRaw("AVG({$table}.center_lat) as lat")
            ->selectRaw("AVG({$table}.center_lng) as lng")
            ->selectRaw("COUNT({$table}.id) as jumlah_fitur")
            ->selectRaw("SUM(CASE WHEN {$table}.status_anomali = 'anomali' THEN 1 ELSE 0 END) as jumlah_anomali")
            ->join($table, "{$table}.dataset_id", '=', 'shp_datasets.id')
            ->where('shp_datasets.kantah_id', $kantahId)
            ->whereNotNull("{$table}.center_lat")
            ->whereNotNull("{$table}.center_lng")
            ->groupBy('shp_datasets.id', 'shp_datasets.kode', 'shp_datasets.nama', 'shp_datasets.wilayah')
            ->get();

        $projects = $rows->map(fn ($row) => [
            'dataset_id' => $row->id,
            'kode' => $row->kode,
            'nama' => $row->nama,
            'wilayah' => $row->wilayah,
            'lat' => $row->lat !== null ? (float) $row->lat : null,
            'lng' => $row->lng !== null ? (float) $row->lng : null,
            'jumlah_fitur' => (int) $row->jumlah_fitur,
            'jumlah_anomali' => (int) $row->jumlah_anomali,
        ])->filter(fn ($p) => $p['lat'] !== null && $p['lng'] !== null)->values();

        return response()->json(['data' => $projects]);
    }

    /**
     * Peta Beranda publik: JUMLAH BIDANG TANAH per wilayah, level-nya mengikuti
     * zoom peta (diputuskan frontend, lihat PetaSebaranWilayah.jsx):
     *   level=provinsi   -> per provinsi        (zoom out)
     *   level=kabupaten  -> per kabupaten/kota  (zoom tengah)
     *   level=desa       -> per desa/kelurahan  (zoom in; WAJIB kirim `bbox` supaya ringan)
     *
     * Dibaca dari tabel ringkasan `ringkasan_wilayah` (dihitung saat impor, lihat
     * App\Support\RingkasanWilayah), BUKAN dari jutaan baris shp_features.
     * Provinsi/Kab-Kota diambil dari wilayah kerja kantah pemilik project (kantah.provinsi_id /
     * kabupaten_kota_id -> wilayah_provinsis/kabupaten_kotas: nama + titik pusat), BUKAN dari
     * kode_wilayah SHP yang berupa kode internal BPN. Level desa memakai nama kelurahan/kecamatan dari atribut SHP
     * dan posisi = rata-rata center bidang di desa itu.
     *
     * Query string: level, tipe (checker|validator), provinsi (kode 2 digit, utk level kabupaten),
     * kabupaten (kode 4 digit, utk level desa), bbox ("selatan,barat,utara,timur", derajat).
     */
    public function sebaranWilayah(Request $request): JsonResponse
    {
        $level = $request->input('level');
        if (! in_array($level, ['provinsi', 'kabupaten', 'desa'], true)) {
            $level = 'provinsi';
        }
        $sumber = $request->input('tipe') === 'validator' ? 'validasi' : 'checker';
        $bbox = $this->parseBbox($request->input('bbox'));
        // Drill-down: kab/kota HANYA milik provinsi terpilih (kode referensi 2 digit), desa HANYA
        // milik kab/kota terpilih (kode referensi 4 digit). Kosong = semua (mis. zoom manual tanpa klik).
        $indukProv = preg_match('/^[0-9]{2}$/', (string) $request->input('provinsi')) ? (string) $request->input('provinsi') : null;
        $indukKab = preg_match('/^[0-9]{4}$/', (string) $request->input('kabupaten')) ? (string) $request->input('kabupaten') : null;

        $totalBidang = (int) DB::table('ringkasan_wilayah')->where('sumber', $sumber)->sum('total');

        // NAMA provinsi & kab/kota TIDAK diturunkan dari awalan kode_wilayah SHP (itu kode internal BPN,
        // mis. "102801", bukan kode Kemendagri) — melainkan dari wilayah kerja kantah pemilik project:
        // ringkasan -> shp_datasets.kantah_id -> kantah.kabupaten_kota_id / provinsi_id -> tabel referensi.
        $dasarWilayah = fn () => DB::table('ringkasan_wilayah as r')
            ->join('shp_datasets as d', 'd.id', '=', 'r.dataset_id')
            ->leftJoin('kantah as k', 'k.id', '=', 'd.kantah_id')
            ->leftJoin('kabupaten_kotas as kk', 'kk.id', '=', 'k.kabupaten_kota_id')
            // Provinsi diutamakan dari kab/kota (kk.provinsi_id) supaya titik provinsi & kab/kota SELALU konsisten.
            ->leftJoin('wilayah_provinsis as p', 'p.id', '=', DB::raw('COALESCE(kk.provinsi_id, k.provinsi_id)'))
            ->where('r.sumber', $sumber);

        $dalamBbox = function (?float $lat, ?float $lng) use ($bbox): bool {
            if ($lat === null || $lng === null) {
                return false;
            }
            if (! $bbox) {
                return true;
            }

            return $lat >= $bbox[0] && $lat <= $bbox[2] && $lng >= $bbox[1] && $lng <= $bbox[3];
        };

        $judul = fn (?string $teks) => mb_convert_case(trim((string) $teks), MB_CASE_TITLE, 'UTF-8');
        $terpotong = false;
        $data = collect();

        if ($level === 'provinsi' || $level === 'kabupaten') {
            $t = $level === 'provinsi' ? 'p' : 'kk';
            $rows = $dasarWilayah()
                ->whereNotNull("{$t}.id")
                ->when($level === 'kabupaten' && $indukProv, fn ($q) => $q->where('p.kode', $indukProv))
                ->selectRaw("{$t}.kode as kode, {$t}.nama as nama, {$t}.lat as lat, {$t}.lng as lng, SUM(r.total) as total, SUM(r.anomali) as anomali")
                ->groupByRaw("{$t}.id, {$t}.kode, {$t}.nama, {$t}.lat, {$t}.lng")
                ->get();

            $data = $rows->map(fn ($r) => [
                'kode' => $r->kode,
                'nama' => $r->nama,
                'lat' => $r->lat !== null ? (float) $r->lat : null,
                'lng' => $r->lng !== null ? (float) $r->lng : null,
                'total_bidang' => (int) $r->total,
                'total_anomali' => (int) $r->anomali,
            ])->filter(fn ($d) => $dalamBbox($d['lat'], $d['lng']))->sortByDesc('total_bidang')->values();
        } else {
            $batas = 3000;
            $q = $dasarWilayah()
                ->where('r.jumlah_titik', '>', 0)
                ->when($indukKab, fn ($q) => $q->where('kk.kode', $indukKab))
                ->selectRaw('r.kode_wilayah, r.kecamatan, r.kelurahan, kk.nama as kab_nama, SUM(r.total) as total, SUM(r.anomali) as anomali, SUM(r.sum_lat) / (SUM(r.jumlah_titik))::float8 as lat, SUM(r.sum_lng) / (SUM(r.jumlah_titik))::float8 as lng')
                ->groupBy('r.kode_wilayah', 'r.kecamatan', 'r.kelurahan', 'kk.nama');

            if ($bbox) {
                $q->havingRaw('SUM(r.sum_lat) / (SUM(r.jumlah_titik))::float8 BETWEEN ? AND ?', [$bbox[0], $bbox[2]])
                    ->havingRaw('SUM(r.sum_lng) / (SUM(r.jumlah_titik))::float8 BETWEEN ? AND ?', [$bbox[1], $bbox[3]]);
            }

            $rows = $q->orderByRaw('SUM(r.total) DESC')->limit($batas + 1)->get();
            $terpotong = $rows->count() > $batas;
            $rows = $rows->take($batas);

            $data = $rows->map(fn ($r) => [
                'kode' => $r->kode_wilayah,
                'nama' => $r->kelurahan !== '' ? $judul($r->kelurahan) : '(Desa tanpa nama)',
                'kecamatan' => $r->kecamatan !== '' ? $judul($r->kecamatan) : null,
                'kabupaten' => $r->kab_nama,
                'lat' => (float) $r->lat,
                'lng' => (float) $r->lng,
                'total_bidang' => (int) $r->total,
                'total_anomali' => (int) $r->anomali,
            ])->values();
        }

        return response()->json([
            'level' => $level,
            'data' => $data,
            'total_bidang' => $totalBidang,
            'terpotong' => $terpotong,
        ]);
    }

    /**
     * Pencarian wilayah untuk kotak cari di peta Beranda publik: provinsi &
     * kabupaten/kota (tabel referensi) + desa yang punya bidang tanah.
     * Mengembalikan titik pusat supaya peta bisa terbang ke sana.
     */
    public function cariWilayah(Request $request): JsonResponse
    {
        $q = trim((string) $request->input('q', ''));
        if (mb_strlen($q) < 3) {
            return response()->json(['data' => []]);
        }
        $like = '%'.str_replace(['\\', '%', '_'], ['\\\\', '\\%', '\\_'], mb_strtolower($q)).'%';
        $sumber = $request->input('tipe') === 'validator' ? 'validasi' : 'checker';

        $hasil = collect();

        foreach (WilayahProvinsi::whereRaw('LOWER(nama) LIKE ?', [$like])->orderBy('nama')->limit(3)->get() as $w) {
            $hasil->push(['tingkat' => 'provinsi', 'nama' => $w->nama, 'lat' => (float) $w->lat, 'lng' => (float) $w->lng]);
        }
        foreach (KabupatenKota::whereRaw('LOWER(nama) LIKE ?', [$like])->orderBy('nama')->limit(5)->get() as $w) {
            $hasil->push(['tingkat' => 'kabupaten', 'nama' => $w->nama, 'lat' => (float) $w->lat, 'lng' => (float) $w->lng]);
        }

        $desa = DB::table('ringkasan_wilayah')
            ->where('sumber', $sumber)
            ->where('jumlah_titik', '>', 0)
            ->whereRaw('LOWER(kelurahan) LIKE ?', [$like])
            ->selectRaw('kecamatan, kelurahan, SUM(sum_lat) / (SUM(jumlah_titik))::float8 as lat, SUM(sum_lng) / (SUM(jumlah_titik))::float8 as lng')
            ->groupBy('kecamatan', 'kelurahan')
            ->limit(5)
            ->get();
        foreach ($desa as $d) {
            $hasil->push([
                'tingkat' => 'desa',
                'nama' => mb_convert_case($d->kelurahan, MB_CASE_TITLE, 'UTF-8').($d->kecamatan !== '' ? ', '.mb_convert_case($d->kecamatan, MB_CASE_TITLE, 'UTF-8') : ''),
                'lat' => (float) $d->lat,
                'lng' => (float) $d->lng,
            ]);
        }

        return response()->json(['data' => $hasil->values()]);
    }

    /** "selatan,barat,utara,timur" -> [s, w, n, e] (float), atau null kalau tidak valid. */
    private function parseBbox(mixed $nilai): ?array
    {
        if (! is_string($nilai)) {
            return null;
        }
        $bagian = explode(',', $nilai);
        if (count($bagian) !== 4 || collect($bagian)->contains(fn ($b) => ! is_numeric($b))) {
            return null;
        }
        [$s, $w, $n, $e] = array_map('floatval', $bagian);

        return ($s <= $n && $w <= $e) ? [$s, $w, $n, $e] : null;
    }

    /**
     * "Overall Accuracy" (kesepakatan checker vs validator) untuk SATU
     * kantah — dipakai OverallAccuracyDetail & AkurasiPerJenisTable di
     * bawah peta Beranda publik, dimunculkan begitu marker kantah-nya
     * diklik (lihat LandingBeranda.jsx). Logikanya SAMA dengan
     * BerandaController::akurasiValidasi() (satu pasangan project dihitung
     * SEKALI pakai hasil TERBARU-nya, lihat docblock di sana), tapi versi
     * publik: tidak butuh auth, scope kantah datang dari query string
     * `kantah_id` (hasil klik marker), bukan dari user yang login.
     */
    public function akurasiKantah(Request $request): JsonResponse
    {
        $kosong = [
            'benar' => null, 'salah' => null, 'total' => null, 'persentase' => null,
            'jumlah_validasi' => 0, 'terakhir_dihitung' => null,
            'tp' => null, 'fp' => null, 'fn' => null, 'tn' => null,
            'precision' => null, 'recall' => null, 'f1' => null,
            'specificity' => null, 'npv' => null, 'tingkat_kesalahan' => null,
            'akurasi_per_jenis' => [], 'non_anomali' => null,
        ];

        $kantahId = $request->filled('kantah_id') ? $request->integer('kantah_id') : null;
        if (! $kantahId) {
            return response()->json($kosong);
        }

        $query = ValidasiRiwayat::query()
            ->whereNotNull('overall_accuracy')
            ->where('kantah_id', $kantahId);

        // Ambil ID baris TERBARU per pasangan project (kode_a, kode_b) —
        // rerun lama untuk pasangan yang sama tidak ikut dihitung dobel.
        $idTerbaruPerPasangan = (clone $query)
            ->selectRaw('MAX(id) as id')
            ->groupBy('kode_a', 'kode_b')
            ->pluck('id');

        if ($idTerbaruPerPasangan->isEmpty()) {
            return response()->json($kosong);
        }

        $rekap = ValidasiRiwayat::query()
            ->whereIn('id', $idTerbaruPerPasangan)
            ->selectRaw('COUNT(*) as jumlah, SUM(total_benar) as total_benar, SUM(total_salah) as total_salah, MAX(created_at) as terakhir')
            ->first();

        $benar = (int) ($rekap->total_benar ?? 0);
        $salah = (int) ($rekap->total_salah ?? 0);
        $total = $benar + $salah;

        // Jumlahkan TP/FP/FN/TN dari `analitik.keseluruhan` MAUPUN dari
        // `analitik.per_jenis` (JSON, hasil service Python) tiap baris
        // terbaru-per-pasangan — dipakai kartu OverallAccuracyDetail
        // (confusion matrix + Metrik Lainnya) DAN AkurasiPerJenisTable.
        // Logika SAMA dengan BerandaController::akurasiValidasi() (lihat
        // docblock di sana), sengaja diduplikasi karena versi publik ini
        // scope-nya dari query string `kantah_id`, bukan user login.
        $tp = $fp = $fn = $tn = 0;
        $perJenisAgg = [];
        ValidasiRiwayat::query()
            ->whereIn('id', $idTerbaruPerPasangan)
            ->select('analitik')
            ->cursor()
            ->each(function (ValidasiRiwayat $riwayat) use (&$tp, &$fp, &$fn, &$tn, &$perJenisAgg) {
                $k = $riwayat->analitik['keseluruhan'] ?? null;
                if ($k) {
                    $tp += (int) ($k['tp'] ?? 0);
                    $fp += (int) ($k['fp'] ?? 0);
                    $fn += (int) ($k['fn'] ?? 0);
                    $tn += (int) ($k['tn'] ?? 0);
                }

                foreach ($riwayat->analitik['per_jenis'] ?? [] as $j) {
                    $kode = $j['kode'] ?? null;
                    if (! $kode) {
                        continue;
                    }
                    $perJenisAgg[$kode] ??= ['tp' => 0, 'fp' => 0, 'fn' => 0];
                    $perJenisAgg[$kode]['tp'] += (int) ($j['tp'] ?? 0);
                    $perJenisAgg[$kode]['fp'] += (int) ($j['fp'] ?? 0);
                    $perJenisAgg[$kode]['fn'] += (int) ($j['fn'] ?? 0);
                }
            });

        $precision = ($tp + $fp) > 0 ? $tp / ($tp + $fp) : null;
        $recall = ($tp + $fn) > 0 ? $tp / ($tp + $fn) : null;
        $f1 = ($precision !== null && $recall !== null && ($precision + $recall) > 0)
            ? (2 * $precision * $recall) / ($precision + $recall) : null;
        $specificity = ($tn + $fp) > 0 ? $tn / ($tn + $fp) : null;
        $npv = ($tn + $fn) > 0 ? $tn / ($tn + $fn) : null;

        $akurasiPerJenis = collect(ShpFeature::labelJenisAnomaliDashboard())
            ->map(function (string $label, string $kode) use ($perJenisAgg) {
                $agg = $perJenisAgg[$kode] ?? ['tp' => 0, 'fp' => 0, 'fn' => 0];
                $benarJenis = $agg['tp'];
                $salahJenis = $agg['fp'] + $agg['fn'];
                $totalJenis = $benarJenis + $salahJenis;

                return [
                    'kode' => $kode,
                    'label' => $label,
                    'total' => $totalJenis,
                    'benar' => $benarJenis,
                    'salah' => $salahJenis,
                    'akurasi' => $totalJenis > 0 ? round($benarJenis / $totalJenis * 100, 2) : null,
                ];
            })
            ->sortByDesc('total')
            ->values()
            ->all();

        $nonAnomaliTotal = $fn + $tn;
        $nonAnomali = [
            'kode' => 'non_anomali',
            'label' => 'Non Anomali',
            'total' => $nonAnomaliTotal,
            'benar' => $tn,
            'salah' => $fn,
            'akurasi' => $nonAnomaliTotal > 0 ? round($tn / $nonAnomaliTotal * 100, 2) : null,
        ];

        return response()->json([
            'benar' => $benar,
            'salah' => $salah,
            'total' => $total,
            'persentase' => $total > 0 ? round($benar / $total * 100, 2) : null,
            'jumlah_validasi' => (int) $rekap->jumlah,
            'terakhir_dihitung' => $rekap->terakhir ? Carbon::parse($rekap->terakhir)->toIso8601String() : null,
            'tp' => $tp, 'fp' => $fp, 'fn' => $fn, 'tn' => $tn,
            'precision' => $precision !== null ? round($precision * 100, 2) : null,
            'recall' => $recall !== null ? round($recall * 100, 2) : null,
            'f1' => $f1 !== null ? round($f1 * 100, 2) : null,
            'specificity' => $specificity !== null ? round($specificity * 100, 2) : null,
            'npv' => $npv !== null ? round($npv * 100, 2) : null,
            'tingkat_kesalahan' => $total > 0 ? round($salah / $total * 100, 2) : null,
            'akurasi_per_jenis' => $akurasiPerJenis,
            'non_anomali' => $nonAnomali,
        ]);
    }
}
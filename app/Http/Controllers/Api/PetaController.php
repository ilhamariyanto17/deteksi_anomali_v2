<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\KabupatenKota;
use App\Models\ShpDataset;
use App\Models\ShpFeature;
use App\Models\ShpFeatureValidasi;
use App\Models\ShpPersilCleansing;
use App\Models\WilayahDesa;
use App\Models\WilayahKecamatan;
use App\Support\AnomaliSldBuilder;
use App\Support\RingkasanBeranda;
use App\Support\TitikSldBuilder;
use App\Support\VektorSldBuilder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

/**
 * CATATAN (shp_features_validasi): sejak ada tabel KEMBAR
 * `shp_features_validasi` (data hasil impor user ber-type "validator", lihat
 * migrasi create_shp_features_validasi_table & model ShpFeatureValidasi),
 * seluruh method di controller ini SENGAJA membaca dari KEDUA tabel
 * (`shp_features` milik checker + `shp_features_validasi` milik validator)
 * lewat helper modelClasses() di bawah — supaya bidang tanah hasil impor
 * validator ikut tampil di tabel/pencarian & ringkasan peta admin, bukan
 * cuma hasil checker. Rendering RASTER-nya sendiri (WMS) tetap dua layer
 * GeoServer terpisah (lihat config('geoserver.layer')/('geoserver.layer_validasi')
 * & method layers() di bawah) — bukan digabung, supaya frontend tetap bisa
 * menyalakan/mematikan tampilan checker vs validator secara independen.
 */
class PetaController extends Controller
{
    /**
     * Kelas Model checker & validator, dengan key yang dipakai konsisten di
     * seluruh response JSON controller ini (field `sumber` pada tiap baris
     * atribut bidang) — satu sumber kebenaran dipakai bidang(), extent(),
     * fiturSatuan(), show(), dan ringkasanProject() di bawah.
     */
    private function modelClasses(): array
    {
        return [
            'checker' => ShpFeature::class,
            'validator' => ShpFeatureValidasi::class,
        ];
    }

    /**
     * Sub-set modelClasses() yang BOLEH dilihat user saat ini, berdasarkan
     * TIPE user-nya sendiri (kolom `type` pada tabel users, nilai persis
     * 'checker' atau 'validator' — sama dengan key modelClasses() di atas).
     * PENTING: ini atribut USER, BUKAN atribut kantah — `kantah_id` cuma
     * penanda wilayah kerja/isolasi data (lihat terapkanFilterUmum()), dan
     * satu kantah yang sama bisa punya user bertipe checker maupun validator.
     *
     * Ini mengganti perilaku lama yang SELALU membaca kedua tabel
     * (shp_features + shp_features_validasi) apa adanya di semua method
     * (bidang(), extent(), fiturSatuan(), show(), ringkasanProject(),
     * layers()) — sekarang user bertipe "checker" HANYA melihat
     * shp_features, dan user bertipe "validator" HANYA melihat
     * shp_features_validasi, baik di tabel/pencarian MAUPUN di layer WMS.
     *
     * Admin (role='admin', atau user yang kolom `type`-nya kosong/'admin')
     * tetap melihat KEDUA tabel — fallback ke perilaku lama.
     *
     * ASUMSI: kolom `type` ada langsung di tabel users ($user->type — lihat
     * App\Models\User::isChecker()/isValidator(), nilai 'checker'/'validator'
     * atau 'admin' untuk yang bukan keduanya).
     */
    /**
     * Query `sumber_data=cleansing` -> Beranda sedang menampilkan Data Cleansing
     * (tabel shp_persil_cleansing). DEFAULT di sini = data sebelum cleansing (perilaku lama
     * halaman Peta); Beranda selalu mengirim nilainya secara eksplisit.
     */
    private function pakaiCleansing(Request $request): bool
    {
        // Validator tidak punya Data Cleansing (khusus jalur checker): selalu shp_features_validasi.
        if ($request->user()?->isValidator()) {
            return false;
        }

        return $request->input('sumber_data') === 'cleansing';
    }

    /**
     * modelClassesUntukUser() ATAU, untuk sumber Data Cleansing, satu tabel khusus
     * (key 'cleansing') — isolasi per kantah tetap lewat filter dataset di tiap method.
     */
    private function modelClassesSumber(Request $request): array
    {
        return $this->pakaiCleansing($request)
            ? ['cleansing' => ShpPersilCleansing::class]
            : $this->modelClassesUntukUser($request->user());
    }

    private function modelClassesUntukUser($user): array
    {
        $semua = $this->modelClasses();

        if (! $user) {
            return $semua;
        }

        // SENGAJA TIDAK memakai $user->isAdmin()/role di sini. `role` cuma
        // mengatur ISOLASI KANTAH (lihat terapkanFilterUmum(), dataset milik
        // kantah mana yang boleh dilihat) — dimensi TERPISAH dari `type`
        // (checker/validator/admin) yang menentukan tabel bidang tanah mana
        // yang boleh dilihat. Akun dengan role='admin' TAPI type='checker'
        // tetap harus dibatasi ke shp_features saja di sini; sebaliknya juga
        // begitu. Hanya type bernilai 'admin' (atau kosong/null) yang lihat
        // KEDUA tabel.
        // Operator (PARADIGM-A) hanya boleh melihat data jalur checker, sama seperti user checker.
        $tipeUser = $user->type === 'operator' ? 'checker' : $user->type;

        if ($tipeUser && isset($semua[$tipeUser])) {
            return [$tipeUser => $semua[$tipeUser]];
        }

        // type null ATAU 'admin' -> fallback lihat keduanya.
        return $semua;
    }

    /**
     * Mengembalikan daftar BIDANG TANAH ASLI (hasil impor SHP, tabel
     * shp_features) sebagai ATRIBUT SAJA (TANPA geometry) — dipakai untuk
     * tabel/daftar & pencarian di halaman Peta admin, dipaginasi.
     *
     * PENTING (arsitektur baru): endpoint ini SENGAJA tidak lagi mengembalikan
     * geometry/GeoJSON seperti sebelumnya. Rendering seluruh bidang di peta
     * sekarang dilakukan GeoServer lewat WMS (lihat method layers() di bawah
     * untuk konfigurasinya), dan geometry SATU fitur (mis. saat baris tabel
     * diklik) diambil terpisah lewat WFS langsung dari frontend ke GeoServer
     * (lihat frontend/src/api/geoserver.js) — bukan lewat endpoint ini.
     * Ini menghindari serialisasi geometry untuk ribuan/jutaan baris sekaligus.
     *
     * Cakupan defaultnya seluruh Indonesia; bisa dipersempit lewat filter
     * wilayah administratif berjenjang (provinsi_id -> kabupaten_kota_id ->
     * kecamatan_id -> desa_id), yang mengacu ke tabel referensi
     * wilayah_provinsis/kabupaten_kotas/wilayah_kecamatans/wilayah_desas
     * (BUKAN tabel "provinsis" lama yang dipakai modul kantor BPN publik).
     */
    public function bidang(Request $request): JsonResponse
    {
        // Halaman/limit atribut saja (ringan, tanpa geometry) — default 2000
        // baris cukup untuk tabel & pencarian; naikkan/kirim limit=0 (semua)
        // saat sudah difilter sampai level sempit. Limit ini berlaku untuk
        // TOTAL gabungan checker+validator (bukan 2000 per tabel), supaya
        // perilakunya konsisten dengan sebelum ada tabel validasi.
        $limit = (int) $request->input('limit', 2000);

        $totalFitur = 0;
        $totalAnomali = 0;
        $totalSehat = 0;
        $fitur = collect();

        foreach ($this->modelClassesSumber($request) as $sumber => $modelClass) {
            $query = $modelClass::query()->punyaGeometri();

            // Filter wilayah administratif berjenjang: makin spesifik
            // levelnya, makin diprioritaskan (desa > kecamatan > kab/kota >
            // provinsi). terapkanFilterWilayah()/terapkanFilterUmum() ditulis
            // generik terhadap query builder yang dikirim, jadi dipakai ulang
            // apa adanya untuk kedua tabel (skema kolomnya sama persis).
            $this->terapkanFilterWilayah($query, $request);
            $this->terapkanFilterUmum($query, $request);

            // Total anomali & sehat DARI HASIL FILTER SAAT INI (wilayah, jenis
            // anomali, project, kantah, pencarian — semua filter yang sudah
            // diterapkan di atas) — dipakai frontend untuk menampilkan stat
            // card "Total Bidang / Total Anomali / Total Sehat" di halaman
            // Peta admin, gaya yang sama seperti StatCard di Beranda (lihat
            // BerandaController). Dijumlahkan dari KEDUA tabel.
            $totalFitur += (clone $query)->count();
            $totalAnomali += (clone $query)->where('status_anomali', 'anomali')->count();
            $totalSehat += (clone $query)->where('status_anomali', 'sehat')->count();

            // Sisa kuota limit gabungan — kalau tabel checker sudah memenuhi
            // seluruh limit, tabel validator tidak perlu di-query barisnya
            // sama sekali (tetap dihitung untuk total_fitur/anomali/sehat di
            // atas, hanya baris atributnya yang dilewati).
            $sisaLimit = $limit > 0 ? $limit - $fitur->count() : null;
            if ($sisaLimit !== null && $sisaLimit <= 0) {
                continue;
            }
            if ($sisaLimit !== null) {
                $query->limit($sisaLimit);
            }

            // Tandai tiap baris dengan asal tabelnya ('checker'/'validator')
            // — dipakai frontend untuk badge/filter "Sumber Data" di tabel
            // Peta admin, supaya bidang checker & validator untuk NIB yang
            // sama tidak tertukar/dianggap duplikat.
            $baris = $query->get()->map(
                fn ($f) => array_merge($f->toAtributArray(), ['sumber' => $sumber])
            );
            $fitur = $fitur->concat($baris);
        }

        return response()->json([
            'data' => $fitur->values(),
            'total_fitur' => $totalFitur,
            'total_anomali' => $totalAnomali,
            'total_sehat' => $totalSehat,
            'jumlah_ditampilkan' => $fitur->count(),
        ]);
    }

    /**
     * Bounding box (extent) dari seluruh hasil filter saat ini, dipakai
     * frontend untuk fitBounds awal ke cakupan data TANPA perlu mengunduh
     * geometry satu-satu — dihitung langsung oleh PostGIS (ST_Extent) di
     * sisi database, bukan di browser.
     */
    public function extent(Request $request): JsonResponse
    {
        // ST_Extent dihitung TERPISAH per tabel (checker & validator), lalu
        // digabung jadi satu bbox gabungan di PHP (ambil minx/miny terkecil
        // & maxx/maxy terbesar antara keduanya) — supaya fitBounds awal di
        // frontend mencakup bidang dari KEDUA sumber data, bukan cuma checker.
        $bboxGabungan = null;

        foreach ($this->modelClassesSumber($request) as $modelClass) {
            $query = $modelClass::query()->punyaGeometri();
            $this->terapkanFilterWilayah($query, $request);
            $this->terapkanFilterUmum($query, $request);

            $row = $query->select(DB::raw('ST_Extent(geom) as bbox'))->first();
            $bbox = $row?->bbox; // format teks: "BOX(minx miny,maxx maxy)"

            if (! $bbox || ! preg_match('/BOX\(([-\d.]+) ([-\d.]+),([-\d.]+) ([-\d.]+)\)/', $bbox, $m)) {
                continue;
            }

            $bboxSisi = [
                'minx' => (float) $m[1], 'miny' => (float) $m[2],
                'maxx' => (float) $m[3], 'maxy' => (float) $m[4],
            ];

            $bboxGabungan = $bboxGabungan === null ? $bboxSisi : [
                'minx' => min($bboxGabungan['minx'], $bboxSisi['minx']),
                'miny' => min($bboxGabungan['miny'], $bboxSisi['miny']),
                'maxx' => max($bboxGabungan['maxx'], $bboxSisi['maxx']),
                'maxy' => max($bboxGabungan['maxy'], $bboxSisi['maxy']),
            ];
        }

        return response()->json(['bbox' => $bboxGabungan]);
    }

    /**
     * Fallback endpoint: satu fitur LENGKAP dengan geometry-nya (GeoJSON),
     * dicari berdasarkan `id` ATAU `nib`. Dipakai frontend HANYA sebagai
     * cadangan bila GeoServer/WFS tidak tersedia — jalur utama untuk
     * highlight+fitBounds satu bidang adalah WFS GetFeature langsung ke
     * GeoServer (lihat frontend/src/api/geoserver.js), karena itu lebih
     * dekat ke sumber data & tidak membebani Laravel.
     */
    public function fiturSatuan(Request $request): JsonResponse
    {
        $request->validate([
            // `id` sekarang berupa string (kolom ID dari file SHP, bukan lagi
            // angka auto-increment) — lihat ShpFeature::$incrementing.
            'id' => ['required_without:nib', 'string'],
            'nib' => ['required_without:id', 'string'],
        ]);

        // Coba tabel checker (shp_features) dulu, baru validator
        // (shp_features_validasi) kalau tidak ketemu — `id` numerik ATAU
        // `nib` bisa mengacu ke baris di salah satu dari kedua tabel, jadi
        // keduanya perlu dicoba sebelum benar-benar 404.
        foreach ($this->modelClassesSumber($request) as $modelClass) {
            $query = $modelClass::query()->denganGeometri()->punyaGeometri();
            $fitur = $request->filled('id')
                ? $query->where('id', $request->input('id'))->first()
                : $query->where('nib', $request->input('nib'))->first();

            if ($fitur) {
                return response()->json($fitur->toGeoJsonFeature());
            }
        }

        abort(404);
    }

    /**
     * Tingkat (Berat/Sedang/Ringan) + nilai ukur (mis. persen tumpang tindih) per jenis anomali satu bidang,
     * untuk popup info bidang. Aturan sama dengan modul Penilaian (App\Support\Penilaian\Tingkat). Hanya membaca.
     * Ukuran dibaca langsung dari baris bidang yang diklik (tabel checker MAUPUN validator).
     */
    public function tingkatBidang(Request $request): JsonResponse
    {
        $request->validate(['id' => ['required', 'string']]);
        $id = (string) $request->input('id');

        // kode jenis anomali di tabel bidang => jenis aturan di Tingkat::hitung
        $peta = [
            'overlap_gap' => 'overlap_gap',
            'luas_tdk_sesuai_su' => 'luas_su',
            'luas_tdk_wajar' => 'luas_tidak_wajar',
            'non_bidang' => 'non_bidang',
            'bentuk_tdk_seragam' => 'potong_tahu',
            'bidang_tdk_tepat' => 'shift',
        ];

        foreach ($this->modelClassesSumber($request) as $modelClass) {
            $fitur = $modelClass::query()->where('id', $id)->first([
                'id', 'dataset_id', 'jenis_anomali', 'luas_peta', 'selisih_luas', 'penggunaan', 'jumlah_vertex', 'overlap_ga',
            ]);
            if (! $fitur) {
                continue;
            }

            $luasPeta = ($fitur->luas_peta === null || $fitur->luas_peta === '') ? null : (float) $fitur->luas_peta;
            $kodeList = is_array($fitur->jenis_anomali) ? $fitur->jenis_anomali : [];
            $irisan = in_array('overlap_gap', $kodeList, true) ? $this->irisanBidang((new $modelClass)->getTable(), $fitur, $luasPeta) : [];

            $items = [];
            foreach ($kodeList as $kode) {
                $jenis = $peta[$kode] ?? null;
                if ($jenis === null) {
                    continue; // mis. luar_adm: tidak punya tingkat
                }
                $ev = match ($jenis) {
                    'overlap_gap' => $irisan,
                    'luas_su' => ['luaspeta_m2' => $luasPeta, 'selisih_m2' => $fitur->selisih_luas],
                    'luas_tidak_wajar' => ['luaspeta_m2' => $luasPeta],
                    'non_bidang' => ['luas_geom_m2' => $luasPeta, 'penggunaan' => $fitur->penggunaan],
                    'potong_tahu' => ['luas_geom_m2' => $luasPeta, 'penggunaan' => $fitur->penggunaan, 'jumlah_vertex' => $fitur->jumlah_vertex],
                    default => [], // shift: tidak ada metrik yang tersimpan
                };
                $h = \App\Support\Penilaian\Tingkat::hitung($jenis, $ev);
                $items[] = [
                    'kode' => $kode,
                    'label' => $kode === 'overlap_gap'
                        ? ShpFeature::labelOverlapGap($fitur->overlap_ga)
                        : (ShpFeature::LABEL_JENIS_ANOMALI[$kode] ?? $kode),
                    'tingkat' => $h['tingkat'],
                    'tingkat_label' => $h['tingkat_label'],
                    'metrik_ringkas' => $h['metrik_ringkas'],
                    // Alasan singkat bila tingkat tidak bisa dihitung (supaya popup tidak kosong tanpa penjelasan).
                    'catatan' => $h['tingkat'] !== null ? null : match ($jenis) {
                        'overlap_gap' => stripos((string) $fitur->overlap_ga, 'gap') !== false && stripos((string) $fitur->overlap_ga, 'overlap') === false
                            ? 'bidang bertipe gap; lebar celah tidak tersimpan di data'
                            : 'tidak ada irisan geometri dengan bidang lain',
                        'shift' => 'jarak pergeseran tidak tersimpan',
                        default => 'data ukuran bidang tidak tersedia',
                    },
                ];
            }

            return response()->json(['id' => $id, 'items' => $items]);
        }

        abort(404);
    }

    /**
     * Total luas irisan (> 0,01 m²) satu bidang dengan bidang lain di dataset yang sama + persennya terhadap
     * luas peta (aturan sama dengan DetailKlaimService::bukti_overlap). Kosong bila bukan PostGIS / tidak ada irisan.
     *
     * @return array{luas_overlap_m2?:float,persen_overlap?:?float}
     */
    private function irisanBidang(string $tabel, object $fitur, ?float $luasPeta): array
    {
        if (DB::getDriverName() !== 'pgsql' || ! in_array($tabel, ['shp_features', 'shp_features_validasi', 'shp_persil_cleansing'], true)) {
            return [];
        }
        try {
            $baris = DB::selectOne(
                "SELECT SUM(ST_Area(ST_Intersection(ST_MakeValid(a.geom), ST_MakeValid(n.geom))::geography)) AS luas
                   FROM {$tabel} a
                   JOIN {$tabel} n ON n.dataset_id = a.dataset_id AND n.id <> a.id
                    AND n.geom && a.geom AND ST_Intersects(a.geom, n.geom)
                  WHERE a.id = ?
                    AND ST_Area(ST_Intersection(ST_MakeValid(a.geom), ST_MakeValid(n.geom))::geography) > 0.01",
                [(string) $fitur->id]
            );
        } catch (\Throwable $e) {
            return [];
        }
        $luas = $baris && $baris->luas !== null ? round((float) $baris->luas, 2) : null;
        if ($luas === null || $luas <= 0) {
            return [];
        }

        return [
            'luas_overlap_m2' => $luas,
            'persen_overlap' => ($luasPeta !== null && $luasPeta > 0) ? round($luas / $luasPeta * 100, 1) : null,
        ];
    }

    /**
     * Detail satu bidang tanah (data asli) berdasarkan NIB — termasuk
     * geometry. Dicari di tabel checker (shp_features) dulu, baru validator
     * (shp_features_validasi) kalau tidak ketemu (lihat catatan fiturSatuan()).
     */
    public function show(Request $request, string $nib): JsonResponse
    {
        foreach ($this->modelClassesSumber($request) as $modelClass) {
            $fitur = $modelClass::with('dataset')->denganGeometri()->where('nib', $nib)->first();
            if ($fitur) {
                return response()->json($fitur->toGeoJsonFeature());
            }
        }

        abort(404);
    }

    /**
     * Ringkasan per PROJECT (dataset) untuk tampilan default peta admin:
     * satu titik (pin) per project berisi lokasi pusatnya (rata-rata
     * center_lat/center_lng seluruh fiturnya) + jumlah bidang & anomali —
     * dipakai frontend supaya TIDAK perlu langsung menggambar WMS seluruh
     * Indonesia begitu halaman dibuka (berat), cukup tampilkan pin dulu;
     * WMS baru dimuat setelah pengguna zoom ke satu area atau klik pin ini
     * (lihat kantahScopeDatasetIds pada layers() untuk pola isolasi yang sama).
     *
     * Ikut isolasi per kantah: user role "kantah" hanya melihat pin
     * project miliknya sendiri; role "admin" melihat pin seluruh project.
     */
    public function ringkasanProject(Request $request): JsonResponse
    {
        $user = $request->user();

        // Dihitung TERPISAH per tabel (checker & validator) lalu digabung per
        // dataset_id di PHP — bukan JOIN gabungan satu query, supaya:
        //  - jumlah_fitur/jumlah_anomali per project = total DUA tabel
        //    (dijumlahkan, bukan salah satu menimpa yang lain).
        //  - titik (lat/lng) pin project = rata-rata SEMUA fitur dari kedua
        //    tabel (dihitung dari SUM/COUNT gabungan, bukan rata-rata dari
        //    rata-rata, supaya proyek dengan lebih banyak fitur di satu
        //    tabel tetap punya bobot yang sesuai).
        $gabungan = [];
        $cleansing = $this->pakaiCleansing($request);
        $modelClassesSumber = $this->modelClassesSumber($request);

        // Jalur utama: tabel ringkasan_wilayah (dihitung sekali saat impor; berisi total,
        // jumlah titik ber-koordinat, dan SUM koordinat per wilayah) — tidak perlu
        // JOIN + SUM ke jutaan baris shp_features. Query langsung (else) hanya cadangan
        // kalau ringkasan belum dibangun (php artisan beranda:bangun-ringkasan). Untuk
        // sumber cleansing, ringkasannya harus sudah ada baris 'cleansing'-nya.
        if ($this->ringkasanTersedia('ringkasan_wilayah', $cleansing ? 'cleansing' : null)) {
            foreach ($this->sumberRingkasan(array_keys($modelClassesSumber)) as $sumber) {
                $query = DB::table('ringkasan_wilayah as w')
                    ->join('shp_datasets as d', 'd.id', '=', 'w.dataset_id')
                    ->where('w.sumber', $sumber)
                    ->selectRaw('d.id, d.kode, d.nama, d.wilayah, SUM(w.sum_lat) as lat_sum, SUM(w.sum_lng) as lng_sum, SUM(w.jumlah_titik) as jumlah_titik, SUM(w.total) as jumlah_fitur, SUM(w.anomali) as jumlah_anomali')
                    ->groupBy('d.id', 'd.kode', 'd.nama', 'd.wilayah')
                    ->havingRaw('SUM(w.jumlah_titik) > 0');

                if ($user && ! $user->isAdmin()) {
                    $query->where('d.kantah_id', $user->kantah_id);
                }

                foreach ($query->get() as $row) {
                    $id = $row->id;
                    $gabungan[$id] ??= [
                        'id' => $row->id, 'kode' => $row->kode, 'nama' => $row->nama, 'wilayah' => $row->wilayah,
                        'lat_sum' => 0.0, 'lng_sum' => 0.0, 'jumlah_titik' => 0,
                        'jumlah_fitur' => 0, 'jumlah_anomali' => 0,
                    ];
                    $gabungan[$id]['lat_sum'] += (float) $row->lat_sum;
                    $gabungan[$id]['lng_sum'] += (float) $row->lng_sum;
                    $gabungan[$id]['jumlah_titik'] += (int) $row->jumlah_titik;
                    $gabungan[$id]['jumlah_fitur'] += (int) $row->jumlah_fitur;
                    $gabungan[$id]['jumlah_anomali'] += (int) $row->jumlah_anomali;
                }
            }
        } else {
            foreach ($modelClassesSumber as $modelClass) {
                $table = (new $modelClass)->getTable();

                $query = ShpDataset::query()
                    ->select('shp_datasets.id', 'shp_datasets.kode', 'shp_datasets.nama', 'shp_datasets.wilayah')
                    ->selectRaw("SUM({$table}.center_lat) as lat_sum")
                    ->selectRaw("SUM({$table}.center_lng) as lng_sum")
                    ->selectRaw("COUNT({$table}.id) as jumlah_fitur")
                    ->selectRaw("SUM(CASE WHEN {$table}.status_anomali = 'anomali' THEN 1 ELSE 0 END) as jumlah_anomali")
                    ->join($table, "{$table}.dataset_id", '=', 'shp_datasets.id')
                    ->whereNotNull("{$table}.center_lat")
                    ->whereNotNull("{$table}.center_lng")
                    ->groupBy('shp_datasets.id', 'shp_datasets.kode', 'shp_datasets.nama', 'shp_datasets.wilayah');

                // Isolasi per kantah — pola yang sama dengan terapkanFilterUmum()/layers().
                if ($user && ! $user->isAdmin()) {
                    $query->where('shp_datasets.kantah_id', $user->kantah_id);
                }

                foreach ($query->get() as $row) {
                    $id = $row->id;
                    $gabungan[$id] ??= [
                        'id' => $row->id, 'kode' => $row->kode, 'nama' => $row->nama, 'wilayah' => $row->wilayah,
                        'lat_sum' => 0.0, 'lng_sum' => 0.0, 'jumlah_titik' => 0,
                        'jumlah_fitur' => 0, 'jumlah_anomali' => 0,
                    ];
                    $gabungan[$id]['lat_sum'] += (float) $row->lat_sum;
                    $gabungan[$id]['lng_sum'] += (float) $row->lng_sum;
                    $gabungan[$id]['jumlah_titik'] += (int) $row->jumlah_fitur;
                    $gabungan[$id]['jumlah_fitur'] += (int) $row->jumlah_fitur;
                    $gabungan[$id]['jumlah_anomali'] += (int) $row->jumlah_anomali;
                }
            }

        }

        $projects = collect($gabungan)->map(fn ($row) => [
            'dataset_id' => $row['id'],
            'kode' => $row['kode'],
            'nama' => $row['nama'],
            'wilayah' => $row['wilayah'],
            'lat' => $row['jumlah_titik'] > 0 ? $row['lat_sum'] / $row['jumlah_titik'] : null,
            'lng' => $row['jumlah_titik'] > 0 ? $row['lng_sum'] / $row['jumlah_titik'] : null,
            'jumlah_fitur' => $row['jumlah_fitur'],
            'jumlah_anomali' => $row['jumlah_anomali'],
        ])->values();

        return response()->json(['data' => $projects]);
    }

    /**
     * Konfigurasi layer peta: layer dasar & legenda (seperti sebelumnya),
     * DITAMBAH konfigurasi koneksi GeoServer (WMS/WFS) untuk layer bidang
     * tanah (shp_features) — satu sumber kebenaran di backend supaya
     * frontend tidak perlu meng-hardcode URL/workspace/layer GeoServer.
     */
    public function layers(Request $request): JsonResponse
    {
        // Isolasi per kantah UNTUK LAYER PETA (WMS): karena GeoServer membaca
        // langsung dari Postgres (bukan lewat query Eloquent Laravel), scoping
        // kantah di terapkanFilterUmum() TIDAK otomatis berlaku ke tile WMS —
        // makanya daftar dataset_id yang BOLEH dilihat user (kalau bukan admin)
        // dikirim ke sini, supaya frontend bisa merakit CQL_FILTER
        // "dataset_id IN (...)" sendiri sebelum memanggil WMSTileLayer.
        // null = tidak dibatasi (admin, lihat semua kantah).
        $user = $request->user();
        $datasetIdsDiizinkan = ($user && ! $user->isAdmin())
            ? ShpDataset::where('kantah_id', $user->kantah_id)->pluck('id')->all()
            : null;

        // Wilayah kerja DEFAULT kantah user (kalau bukan admin) — dipakai
        // frontend untuk mengunci filter Provinsi/Kabupaten-Kota di halaman
        // Peta admin otomatis ke wilayah kantah-nya sendiri, TANPA perlu
        // pengguna memilih provinsi manual (lihat Kantah::provinsi()/
        // kabupatenKota() & KantahUserSeeder). null = admin (tetap pilih
        // wilayah nasional secara manual seperti sebelumnya), atau kantah
        // yang wilayah defaultnya belum diisi (fallback ke perilaku lama).
        $wilayahDefault = null;
        if ($user && ! $user->isAdmin() && $user->kantah?->kabupaten_kota_id) {
            $kantah = $user->kantah->loadMissing(['provinsi', 'kabupatenKota']);
            $wilayahDefault = [
                'provinsi_id' => $kantah->provinsi_id,
                'nama_provinsi' => $kantah->provinsi?->nama,
                'kabupaten_kota_id' => $kantah->kabupaten_kota_id,
                'nama_kabupaten_kota' => $kantah->kabupatenKota?->nama,
            ];
        }

        // Jumlah bidang per jenis anomali — dihitung LANGSUNG dari data
        // shp_features saat ini (bukan angka statis), jadi otomatis mengikuti
        // berapa pun jumlah project/dataset yang sudah diimpor: makin banyak
        // project makin banyak bidang yang ikut terhitung, tanpa perlu
        // konfigurasi ulang. Ikut ter-isolasi per kantah untuk user non-admin
        // (pola sama seperti terapkanFilterUmum()).
        //
        // Kalau frontend sedang memfilter ke SATU project tertentu (dataset_id
        // di query, lihat datasetIdFilter/pilihProjectDariPin di halaman Peta
        // admin), angka jumlah_bidang di sini HANYA dihitung dari project itu
        // saja — bukan dari seluruh project — supaya panel "Jenis Anomali"
        // selalu menunjukkan angka yang sesuai dengan apa yang sedang dilihat
        // pengguna di peta. Kalau tidak ada dataset_id (mode "Semua Project"),
        // tetap dihitung dari semua project seperti sebelumnya.
        $datasetIdDipilih = $request->integer('dataset_id') ?: null;

        // Kategori (jenis) anomali yang SEDANG dipilih user di kartu
        // "Distribusi 7 Kategori Anomali" (lihat AnomaliBarChart & Dashboard.jsx
        // di frontend, klik salah satu bar/dropdown -> apiGetPetaLayers(datasetId,
        // kategori)). Kalau diisi, sld_body di bawah HANYA berisi warna kategori
        // ini (lihat AnomaliSldBuilder::build()) — SEBELUMNYA parameter ini tidak
        // pernah dibaca di sini sama sekali, jadi klik kategori di dashboard cuma
        // menyaring bidang mana yang tampil (lewat CQL_FILTER di frontend), TAPI
        // warnanya tetap warna gabungan default (tidak pernah berubah ikut warna
        // kategori yang diklik).
        $kategoriTerpilih = $request->filled('kategori') ? $request->input('kategori') : null;

        // Tabel checker/validator mana yang BOLEH dilihat user saat ini —
        // user bertipe "checker" hanya shp_features, user bertipe "validator"
        // hanya shp_features_validasi, admin/user tanpa type tetap dua-duanya
        // (lihat modelClassesUntukUser()). Dipakai untuk jumlahBidangPerJenis
        // DI BAWAH, dan untuk menentukan config GeoServer mana yang dikirim
        // ke frontend (field 'geoserver'/'geoserver_validasi' di response).
        $cleansing = $this->pakaiCleansing($request);
        $modelClassesUser = $this->modelClassesSumber($request);
        $tampilkanChecker = array_key_exists('checker', $modelClassesUser);
        $tampilkanValidator = array_key_exists('validator', $modelClassesUser);
        // Sumber Data Cleansing: titik & vektor pendukung ber-tipe_data 'cleansing' ikut ditampilkan.
        $tampilkanCleansing = array_key_exists('cleansing', $modelClassesUser);

        // Query per jenis anomali dijalankan ke tabel yang diizinkan saja
        // (lihat $modelClassesUser di atas) lalu dijumlahkan, supaya badge
        // angka di panel Layer tidak ikut menghitung tabel yang memang tidak
        // boleh dilihat user ini.
        $buatQueryFitur = function (string $modelClass) use ($datasetIdsDiizinkan, $datasetIdDipilih) {
            $q = $modelClass::query()->punyaGeometri();
            // Isolasi kantah memakai daftar dataset_id yang sudah dihitung di atas
            // (lebih ringan daripada whereHas/EXISTS per baris di tabel jutaan baris).
            if ($datasetIdsDiizinkan !== null) {
                $q->whereIn('dataset_id', $datasetIdsDiizinkan);
            }
            if ($datasetIdDipilih) {
                $q->where('dataset_id', $datasetIdDipilih);
            }

            return $q;
        };

        // PERFORMA: dulu 1 query COUNT per jenis anomali per tabel (10 kali scan
        // tabel jutaan baris) sehingga request ini bisa melewati timeout di server.
        // Sekarang SATU query per tabel (COUNT ... FILTER) + cache 5 menit per
        // kombinasi (tabel yang boleh dilihat, scope kantah, project terpilih).
        $kunciCacheJumlah = 'peta:layers:jumlah:'.md5(json_encode([
            array_keys($modelClassesUser), $datasetIdsDiizinkan, $datasetIdDipilih,
        ]));
        // Jalur utama: baca tabel ringkasan_beranda (dihitung sekali saat impor) — tetap
        // cepat walau bidangnya jutaan. Hitung langsung (di bawah) hanya cadangan kalau
        // tabel ringkasan belum ada/masih kosong (belum menjalankan beranda:bangun-ringkasan).
        $jumlahBidangPerJenis = $this->jumlahPerJenisDariRingkasan(array_keys($modelClassesUser), $datasetIdsDiizinkan, $datasetIdDipilih)
            ?? Cache::remember($kunciCacheJumlah, 300, function () use ($buatQueryFitur, $modelClassesUser) {
            $kolomList = ShpFeature::KOLOM_JENIS_ANOMALI;
            $select = [];
            foreach ($kolomList as $kolom) {
                $select[] = "COUNT(*) FILTER (WHERE {$kolom} = true) AS {$kolom}";
            }
            $total = array_fill_keys(array_keys($kolomList), 0);
            foreach ($modelClassesUser as $modelClass) {
                $row = $buatQueryFitur($modelClass)->toBase()->selectRaw(implode(', ', $select))->first();
                foreach ($kolomList as $kode => $kolom) {
                    $total[$kode] += (int) ($row->{$kolom} ?? 0);
                }
            }

            return $total;
        });

        $jumlahProject = ShpDataset::when(
            $user && ! $user->isAdmin(),
            fn ($q) => $q->where('kantah_id', $user->kantah_id)
        )->when(
            $datasetIdDipilih,
            fn ($q) => $q->where('id', $datasetIdDipilih)
        )->count();

        return response()->json([
            'layer_dasar' => [
                ['key' => 'bidang_tanah', 'label' => 'Bidang Tanah', 'default' => true],
                ['key' => 'batas_administrasi', 'label' => 'Batas Administrasi', 'default' => true],
                ['key' => 'jalan', 'label' => 'Jalan', 'default' => true],
                ['key' => 'sungai', 'label' => 'Sungai', 'default' => true],
                ['key' => 'bangunan', 'label' => 'Bangunan', 'default' => false],
                ['key' => 'orthophoto', 'label' => 'Orthophoto 2024', 'default' => true],
                ['key' => 'tutupan_lahan', 'label' => 'Tutupan Lahan', 'default' => false],
                ['key' => 'kontur', 'label' => 'Kontur', 'default' => false],
            ],
            'legend' => [
                // Disederhanakan jadi 2 status saja — SESUAI dengan warna yang
                // BENAR-BENAR digambar di peta (lihat AnomaliSldBuilder::
                // WARNA_ANOMALI/WARNA_SEHAT & catatan di MapView.jsx: ketujuh
                // jenis anomali digambar warna MERAH yang sama, tidak dibedakan
                // per kategori/tingkat keparahan). Sebelumnya ada 4 baris
                // (Prioritas Tinggi/Sedang/Sehat/Belum Diperiksa) yang warna &
                // labelnya TIDAK cocok dengan tampilan peta yang sebenarnya.
                // Rincian 7 jenis anomali (dulu 'kategori' di sini) sudah ada
                // di field `jenis_anomali` di bawah — dipakai frontend untuk
                // dropdown/rincian di bawah baris "Anomali".
                ['key' => 'sehat', 'label' => 'Tidak Anomali (Non-Anomali)', 'warna' => '#22C55E'],
                ['key' => 'anomali', 'label' => 'Anomali', 'warna' => '#EF4444'],
            ],
            // Daftar kode+label jenis anomali (satu sumber kebenaran, sama persis
            // dengan ShpFeature::LABEL_JENIS_ANOMALI) — dikonsumsi checkbox filter
            // "Jenis Anomali" di halaman Peta admin (lihat GET /peta/bidang?jenis[]=...).
            // `kolom`: nama kolom boolean scalar-nya di shp_features (lihat
            // ShpFeature::KOLOM_JENIS_ANOMALI) — dipakai frontend merakit
            // CQL_FILTER WMS langsung (mis. "anomali_overlap_gap = true"),
            // TANPA perlu daftar ID (yang sebelumnya gagal untuk kategori
            // dengan hasil banyak, mis. Overlap-gap).
            // `jumlah_bidang`: jumlah bidang tanah untuk jenis anomali ini SAAT
            // INI (lihat $jumlahBidangPerJenis di atas) — otomatis naik/turun
            // mengikuti jumlah project yang sudah diimpor, dipakai frontend
            // untuk menampilkan badge angka di sebelah tiap checkbox jenis
            // anomali pada panel Layer (lihat halaman Peta admin).
            'jenis_anomali' => collect(ShpFeature::LABEL_JENIS_ANOMALI)
                ->map(fn ($label, $kode) => [
                    'kode' => $kode,
                    'label' => $label,
                    'kolom' => ShpFeature::KOLOM_JENIS_ANOMALI[$kode] ?? null,
                    'jumlah_bidang' => $jumlahBidangPerJenis[$kode] ?? 0,
                ])
                ->values(),
            // Total jumlah project (dataset) yang menjadi sumber angka
            // jumlah_bidang di atas — ditampilkan sebagai konteks ("dihitung
            // dari sekian project") di panel Layer.
            'jumlah_project' => $jumlahProject,
            // Wilayah kerja default kantah (lihat komentar $wilayahDefault di
            // atas) — null untuk admin.
            'wilayah_default' => $wilayahDefault,
            // Echo balik kategori (`?kategori=`) yang diminta pada request INI —
            // BUKAN cuma informasi, tapi PENANDA SINKRONISASI untuk frontend.
            // Dashboard.jsx menyimpan seluruh response ini sebagai state `layers`
            // (termasuk `sld_body` di 'geoserver' di bawah, yang sudah dibangun
            // KHUSUS untuk $kategoriTerpilih). Karena request ini async (fetch ke
            // sini butuh waktu), frontend BUTUH cara memastikan `sld_body` yang lagi
            // dipakai memang sudah "milik" kategori yang SEDANG dipilih user saat
            // ini — bukan sisa response dari kategori sebelumnya yang responsnya
            // baru datang belakangan. Tanpa field ini, frontend gampang menghitung
            // CQL_FILTER (penyaring bidang mana yang tampil) dari kategori yang
            // BARU diklik, padahal sld_body (pewarnanya) masih dari kategori LAMA
            // -> bidang yang baru difilter itu tidak match rule SLD lama manapun,
            // sehingga sempat tergambar HIJAU (fallback ElseFilter/ruleSehat) dulu
            // sebelum sld_body baru datang & warnanya "loncat" ke warna yang benar.
            'kategori_terpilih' => $kategoriTerpilih,
            // Dikonsumsi oleh frontend/src/api/geoserver.js untuk membangun
            // URL WMS (WMSTileLayer) & WFS (GetFeature/GetFeatureInfo).
            // Config layer checker (shp_features) HANYA dikirim kalau tipe
            // kantah user memang boleh melihatnya ($tampilkanChecker di atas)
            // — null kalau tidak, supaya frontend TIDAK merender WMS layer
            // checker sama sekali untuk kantah bertipe "validator".
            'geoserver' => ! $tampilkanChecker ? null : [
                'base_url' => rtrim(config('geoserver.base_url'), '/'),
                'workspace' => config('geoserver.workspace'),
                'layer' => config('geoserver.layer'),
                // Nama lengkap "workspace:layer", format yang dipakai GeoServer
                // pada parameter LAYERS/TYPENAME WMS & WFS.
                'layer_qualified' => config('geoserver.workspace').':'.config('geoserver.layer'),
                // SLD dinamis (warna per 7 jenis anomali, lihat
                // App\Support\AnomaliSldBuilder) — dikirim ke frontend supaya
                // buildWmsLayerProps() (resources/js/api/geoserver.js)
                // menyisipkannya sebagai parameter WMS `sld_body`. SEBELUMNYA
                // endpoint ini tidak pernah mengirim field ini sama sekali,
                // jadi peta di halaman Beranda & Peta admin (yang mengambil
                // config dari SINI, bukan dari ImporShpController::show())
                // selalu memakai default style bawaan GeoServer (tampak hitam
                // solid, bukan warna per jenis anomali).
                'sld_body' => AnomaliSldBuilder::build(config('geoserver.layer'), $kategoriTerpilih),
            ],
            // Konfigurasi layer KEDUA (data validator, tabel
            // shp_features_validasi) — bentuknya SENGAJA sama persis dengan
            // 'geoserver' di atas (base_url & workspace sama, cuma nama layer
            // yang beda, lihat catatan di config/geoserver.php) supaya
            // frontend bisa memakai buildWmsLayerProps() yang sama dari
            // resources/js/api/geoserver.js untuk merakit <WMSTileLayer>.
            // Untuk ADMIN (atau kantah tanpa tipe) tetap dikirim DUA-DUANYA
            // supaya checker & validator ditampilkan berdampingan seperti
            // sebelumnya. Untuk kantah bertipe TERTENTU, HANYA config
            // tipenya sendiri yang dikirim (yang lain null) — supaya peta
            // hanya menampilkan data sesuai tipe kantahnya, bukan seluruhnya.
            // Layer KELIMA: persil Data Cleansing (shp_persil_cleansing) — HANYA dikirim kalau
            // Beranda meminta `sumber_data=cleansing`; pada mode itu 'geoserver', 'geoserver_validasi',
            // 'geoserver_titik' & 'geoserver_vektor' otomatis null (tabel standar tidak ditampilkan).
            'geoserver_cleansing' => ! $cleansing ? null : [
                'base_url' => rtrim(config('geoserver.base_url'), '/'),
                'workspace' => config('geoserver.workspace'),
                'layer' => config('geoserver.layer_persil_cleansing'),
                'layer_qualified' => config('geoserver.workspace').':'.config('geoserver.layer_persil_cleansing'),
                'sld_body' => AnomaliSldBuilder::build(config('geoserver.layer_persil_cleansing'), $kategoriTerpilih),
            ],
            'geoserver_validasi' => ! $tampilkanValidator ? null : [
                'base_url' => rtrim(config('geoserver.base_url'), '/'),
                'workspace' => config('geoserver.workspace'),
                'layer' => config('geoserver.layer_validasi'),
                'layer_qualified' => config('geoserver.workspace').':'.config('geoserver.layer_validasi'),
                'sld_body' => AnomaliSldBuilder::build(config('geoserver.layer_validasi'), $kategoriTerpilih),
            ],
            // Layer KETIGA: titik pendukung (shp_titik — titik overlap/gap hasil
            // impor SHP bertipe Point). Bentuknya SAMA dengan 'geoserver' &
            // 'geoserver_validasi' supaya frontend bisa memakai
            // buildWmsLayerProps() yang sama. Satu tabel untuk checker &
            // validator, dibedakan kolom `tipe_data` — `tipe_data_diizinkan`
            // dipakai frontend merakit CQL_FILTER "tipe_data IN (...)" sesuai
            // tipe user (checker/validator/admin), sama seperti aturan
            // $tampilkanChecker/$tampilkanValidator di atas. null kalau user
            // tidak boleh melihat keduanya.
            'geoserver_titik' => (! $tampilkanChecker && ! $tampilkanValidator && ! $tampilkanCleansing) ? null : [
                'base_url' => rtrim(config('geoserver.base_url'), '/'),
                'workspace' => config('geoserver.workspace'),
                'layer' => config('geoserver.layer_titik'),
                'layer_qualified' => config('geoserver.workspace').':'.config('geoserver.layer_titik'),
                'sld_body' => TitikSldBuilder::build(config('geoserver.layer_titik')),
                'tipe_data_diizinkan' => array_values(array_filter([
                    $tampilkanChecker ? 'checker' : null,
                    $tampilkanValidator ? 'validator' : null,
                    $tampilkanCleansing ? 'cleansing' : null,
                ])),
                'legend' => collect(TitikSldBuilder::JENIS)
                    ->map(fn ($d, $kode) => ['key' => $kode, 'label' => $d['label'], 'warna' => $d['warna']])
                    ->values(),
            ],
            // Layer KEEMPAT: vektor pendukung (shp_vektor — garis hasil impor SHP
            // bertipe PolyLine). Bentuk & aturan `tipe_data_diizinkan` SAMA dengan
            // 'geoserver_titik' di atas.
            'geoserver_vektor' => (! $tampilkanChecker && ! $tampilkanValidator && ! $tampilkanCleansing) ? null : [
                'base_url' => rtrim(config('geoserver.base_url'), '/'),
                'workspace' => config('geoserver.workspace'),
                'layer' => config('geoserver.layer_vektor'),
                'layer_qualified' => config('geoserver.workspace').':'.config('geoserver.layer_vektor'),
                'sld_body' => VektorSldBuilder::build(config('geoserver.layer_vektor')),
                'tipe_data_diizinkan' => array_values(array_filter([
                    $tampilkanChecker ? 'checker' : null,
                    $tampilkanValidator ? 'validator' : null,
                    $tampilkanCleansing ? 'cleansing' : null,
                ])),
                'legend' => [
                    ['key' => 'vektor', 'label' => VektorSldBuilder::LABEL, 'warna' => VektorSldBuilder::WARNA],
                ],
            ],
            // Dipakai frontend merakit CQL_FILTER "dataset_id IN (...)" pada WMS
            // supaya user role "kantah" TIDAK melihat bidang tanah milik kantah
            // lain di peta (lihat komentar di atas). null = admin, tidak dibatasi.
            'kantah_scope_dataset_ids' => $datasetIdsDiizinkan,
            // Config layer WMS untuk basemap "Citra UAV" (lihat
            // config/geoserver.php -> 'layer_uav') — SENGAJA null selama env
            // GEOSERVER_LAYER_UAV belum diisi (belum ada citra UAV yang
            // dipublish), supaya frontend (MapView.jsx) otomatis jatuh
            // kembali ke citra satelit alih-alih menampilkan WMS ke layer
            // yang tidak ada. Begitu env-nya diisi, field ini otomatis
            // terisi tanpa perlu ubah kode lagi.
            'geoserver_uav' => ! config('geoserver.layer_uav') ? null : [
                'base_url' => rtrim(config('geoserver.base_url'), '/'),
                'workspace' => config('geoserver.workspace'),
                'layer' => config('geoserver.layer_uav'),
                'layer_qualified' => config('geoserver.workspace').':'.config('geoserver.layer_uav'),
            ],
        ]);
    }

    /**
     * Menerapkan filter wilayah administratif berjenjang (desa > kecamatan >
     * kabupaten/kota > provinsi) ke query — diekstrak dari bidang() supaya
     * bisa dipakai ulang oleh extent().
     */
    private function terapkanFilterWilayah($query, Request $request): void
    {
        $namaKecamatan = null;
        $namaKelurahan = null;
        $namaKecamatanList = [];

        if ($request->filled('desa_id')) {
            $desa = WilayahDesa::find($request->input('desa_id'));
            $namaKelurahan = $desa?->nama;
        }

        if ($request->filled('kecamatan_id')) {
            $kec = WilayahKecamatan::find($request->input('kecamatan_id'));
            $namaKecamatan = $kec?->nama;
        } elseif ($request->filled('kabupaten_kota_id')) {
            $namaKecamatanList = WilayahKecamatan::where('kabupaten_kota_id', $request->input('kabupaten_kota_id'))
                ->pluck('nama')->all();
        } elseif ($request->filled('provinsi_id')) {
            $kabupatenIds = KabupatenKota::where('provinsi_id', $request->input('provinsi_id'))->pluck('id');
            $namaKecamatanList = WilayahKecamatan::whereIn('kabupaten_kota_id', $kabupatenIds)
                ->pluck('nama')->all();
        }

        if ($namaKelurahan) {
            $query->whereRaw('LOWER(kelurahan) = ?', [Str::lower($namaKelurahan)]);
        } elseif ($namaKecamatan) {
            $query->whereRaw('LOWER(kecamatan) = ?', [Str::lower($namaKecamatan)]);
        } elseif (! empty($namaKecamatanList)) {
            $query->where(function ($q) use ($namaKecamatanList) {
                foreach ($namaKecamatanList as $i => $nama) {
                    $method = $i === 0 ? 'whereRaw' : 'orWhereRaw';
                    $q->{$method}('LOWER(kecamatan) = ?', [Str::lower($nama)]);
                }
            });
        }
    }

    /** Filter umum (dataset, status, tingkat, pencarian teks) — dipakai bidang() & extent(). */
    private function terapkanFilterUmum($query, Request $request): void
    {
        if ($request->filled('dataset')) {
            $query->whereHas('dataset', fn ($q) => $q->where('kode', $request->input('dataset')));
        }

        // Dipakai link "Buka di Peta WebGIS" dari halaman Impor Data (tahu
        // dataset_id numerik-nya langsung, tanpa perlu tahu kode-nya).
        if ($request->filled('dataset_id')) {
            $query->where('dataset_id', $request->integer('dataset_id'));
        }

        // Isolasi per kantah: user role "kantah" hanya melihat bidang tanah dari
        // project (dataset) milik kantah-nya sendiri; role "admin" melihat semua.
        $user = $request->user();
        if ($user && ! $user->isAdmin()) {
            $query->whereHas('dataset', fn ($q) => $q->where('kantah_id', $user->kantah_id));
        }

        // Filter "Prioritas"/"Jenis Anomali"/"Non-Anomali" (panel Layer di
        // halaman Peta admin): status_anomali='sehat' (Non-Anomali) ATAU
        // tingkat_keparahan tertentu ATAU salah satu dari 7 kolom boolean
        // jenis anomali. KETIGANYA WAJIB digabung dalam SATU grup OR yang
        // sama (bukan tiga where() terpisah yang otomatis ke-AND) — karena
        // "sehat" (tidak ada anomali) dan "jenis anomali tertentu" (match
        // salah satu kolom anomali) SALING MENIADAKAN pada baris yang sama:
        // kalau tetap dipisah jadi 2 where() (seperti sebelumnya), pengguna
        // yang mencentang "Non-Anomali" + "Overlap-gap" sekaligus akan selalu
        // dapat 0 hasil (AND dari dua kondisi yang mustahil dipenuhi bareng),
        // padahal maksudnya union ("tampilkan yang salah satu dari keduanya"
        // — sama seperti semantik gabungan status+tingkat yang sudah OR di
        // bawah).
        if ($request->filled('status') || $request->filled('tingkat') || $request->filled('jenis')) {
            $query->where(function ($q) use ($request) {
                if ($request->filled('status')) {
                    $q->orWhere('status_anomali', $request->input('status'));
                }
                if ($request->filled('tingkat')) {
                    $q->orWhereIn('tingkat_keparahan', (array) $request->input('tingkat'));
                }

                // Filter jenis anomali (checkbox multi-pilih di halaman Peta):
                // satu bidang bisa punya lebih dari satu jenis sekaligus, jadi
                // semantik OR — bidang ditampilkan kalau punya SALAH SATU dari
                // jenis yang dicentang. Memakai kolom boolean
                // (ShpFeature::KOLOM_JENIS_ANOMALI), BUKAN whereJsonContains ke
                // kolom `jenis_anomali` — kolom boolean sudah terindeks & satu
                // sumber kebenaran yang sama dipakai CQL_FILTER WMS di peta,
                // supaya tabel/pencarian dan peta selalu konsisten.
                if ($request->filled('jenis')) {
                    $jenisList = array_values(array_filter((array) $request->input('jenis')));
                    $kolomList = array_values(array_filter(array_map(
                        fn ($kode) => ShpFeature::KOLOM_JENIS_ANOMALI[$kode] ?? null,
                        $jenisList
                    )));
                    foreach ($kolomList as $kolom) {
                        $q->orWhere($kolom, true);
                    }
                }
            });
        }

       if ($request->filled('search')) {
    $s = trim($request->input('search'));

    $query->where(function ($q) use ($s) {
        $q->where('nib', 'ILIKE', "%{$s}%")
          ->orWhere('kelurahan', 'ILIKE', "%{$s}%")
          ->orWhere('kecamatan', 'ILIKE', "%{$s}%");
    });
}
    }

    /** Tipe user ('checker'|'validator') -> nama sumber di tabel ringkasan ('checker'|'validasi'). */
    private function sumberRingkasan(array $tipeList): array
    {
        return array_values(array_map(fn ($t) => match ($t) {
            'validator' => 'validasi',
            'cleansing' => 'cleansing',
            default => 'checker',
        }, $tipeList));
    }

    /** True kalau tabel ringkasan ada DAN berisi minimal satu baris (sudah dibangun). */
    private function ringkasanTersedia(string $tabel, ?string $sumber = null): bool
    {
        try {
            if (! Schema::hasTable($tabel)) {
                return false;
            }
            $q = DB::table($tabel);
            if ($sumber !== null) {
                $q->where('sumber', $sumber);
            }

            return $q->exists();
        } catch (\Throwable $e) {
            report($e);

            return false;
        }
    }

    /**
     * Jumlah bidang per jenis anomali dari ringkasan_beranda (SUM beberapa baris ringkasan,
     * bukan COUNT jutaan baris fitur). null = ringkasan belum tersedia -> pemanggil
     * memakai perhitungan langsung. Hasil: [kode jenis => jumlah], sama dengan perhitungan lama.
     */
    private function jumlahPerJenisDariRingkasan(array $tipeList, ?array $datasetIds, ?int $datasetIdDipilih): ?array
    {
        if (! $this->ringkasanTersedia(RingkasanBeranda::TABEL, in_array('cleansing', $tipeList, true) ? 'cleansing' : null)) {
            return null;
        }

        $petaKolom = [
            'overlap_gap' => 'j_overlap_gap',
            'non_bidang' => 'j_non_bidang',
            'luar_adm' => 'j_luar_adm',
            'bidang_tdk_tepat' => 'j_bidang_tdk_tepat',
            'luas_tdk_sesuai_su' => 'j_luas_tdk_sesuai_su',
            'bentuk_tdk_seragam' => 'j_bentuk_tdk_seragam',
            'luas_tdk_wajar' => 'j_luas_tdk_wajar',
            'id_duplikat' => 'j_id_duplikat',
            'nib_duplikat' => 'j_nib_duplikat',
            'geometri_duplikat' => 'j_geometri_duplikat',
        ];

        // Kolom ringkasan belum lengkap (migrasi belum dijalankan) -> pakai cara lama.
        $kolomAda = Schema::getColumnListing(RingkasanBeranda::TABEL);
        foreach ($petaKolom as $kolom) {
            if (! in_array($kolom, $kolomAda, true)) {
                return null;
            }
        }

        $q = DB::table(RingkasanBeranda::TABEL)->whereIn('sumber', $this->sumberRingkasan($tipeList));
        if ($datasetIds !== null) {
            $q->whereIn('dataset_id', $datasetIds);
        }
        if ($datasetIdDipilih) {
            $q->where('dataset_id', $datasetIdDipilih);
        }

        $select = [];
        foreach ($petaKolom as $kolom) {
            $select[] = "COALESCE(SUM({$kolom}), 0) AS {$kolom}";
        }
        $row = $q->selectRaw(implode(', ', $select))->first();

        $hasil = [];
        foreach ($petaKolom as $kode => $kolom) {
            $hasil[$kode] = (int) ($row->{$kolom} ?? 0);
        }

        return $hasil;
    }
}
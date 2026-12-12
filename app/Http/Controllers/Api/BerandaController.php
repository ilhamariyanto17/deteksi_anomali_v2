<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\ShpFeature;
use App\Models\ShpFeatureValidasi;
use App\Models\ShpPersilCleansing;
use App\Models\ValidasiRiwayat;
use App\Support\RingkasanBeranda;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

class BerandaController extends Controller
{
    /** Palet warna tetap per kode jenis anomali — dipakai donut chart distribusi_anomali. */
    private const WARNA_JENIS_ANOMALI = [
        'overlap_gap' => '#E53935',
        'non_bidang' => '#8E24AA',
        'luar_adm' => '#3949AB',
        'bidang_tdk_tepat' => '#00897B',
        'luas_tdk_sesuai_su' => '#FB8C00',
        'bentuk_tdk_seragam' => '#6D4C41',
        'luas_tdk_wajar' => '#546E7A',
        'id_duplikat' => '#F59E0B',
        'nib_duplikat' => '#EC4899',
        'geometri_duplikat' => '#0EA5E9',
    ];

    /**
     * Beranda membaca TABEL RINGKASAN (ringkasan_beranda), bukan menghitung
     * ulang dari jutaan baris shp_features / shp_features_validasi.
     *
     * Ringkasan dihitung sekali per dataset saat impor selesai
     * (ShpImportService::proses() -> RingkasanBeranda::hitungDataset()) dan
     * terhapus otomatis bersama dataset-nya (FK cascade). Di sini cukup
     * dijumlahkan: admin semua dataset, user kantah hanya dataset kantah-nya,
     * checker hanya sumber 'checker', validator hanya sumber 'validasi'
     * (aturan yang sama dengan modelClasses()/queryGabungan()).
     *
     * Bentuk JSON respons SAMA PERSIS dengan perhitungan lama.
     */
    public function index(Request $request): JsonResponse
    {
        // Jaring pengaman rollout: kalau migrasi belum dijalankan atau ringkasan
        // belum pernah dibangun (php artisan beranda:bangun-ringkasan), pakai
        // perhitungan langsung yang lama supaya Beranda tidak kosong.
        $cleansing = $this->pakaiCleansing($request);

        if (! $this->ringkasanSiap($cleansing)) {
            return $this->hitungLangsung($request);
        }

        $user = $request->user();
        $isAdmin = $user && $user->isAdmin();

        $q = $this->queryRingkasan($request, $user, $isAdmin);

        $pilih = [];
        foreach (RingkasanBeranda::KOLOM_ANGKA as $kolom) {
            $pilih[] = "COALESCE(SUM(r.{$kolom}), 0) AS {$kolom}";
        }
        // Kolom kelompok Overlap-gap (sliver/hole) — baru ada setelah migrasi 2026_10_15_000001.
        $adaOgLain = Schema::hasColumn(RingkasanBeranda::TABEL, 'og_lain_total');
        if ($adaOgLain) {
            foreach (RingkasanBeranda::KOLOM_OG_LAIN as $kolom) {
                $pilih[] = "COALESCE(SUM(r.{$kolom}), 0) AS {$kolom}";
            }
        }
        // Data duplikat (baris + grup) untuk bagian "Data Duplikat" di dashboard.
        foreach (array_merge(['j_id_duplikat', 'j_nib_duplikat', 'j_geometri_duplikat'], array_keys(RingkasanBeranda::KOLOM_DUPLIKAT_GRUP)) as $kolom) {
            if (Schema::hasColumn(RingkasanBeranda::TABEL, $kolom)) {
                $pilih[] = "COALESCE(SUM(r.{$kolom}), 0) AS {$kolom}";
            }
        }
        $adaAnomaliTampil = Schema::hasColumn(RingkasanBeranda::TABEL, 'anomali_tampil');
        if ($adaAnomaliTampil) {
            $pilih[] = 'COALESCE(SUM(r.anomali_tampil), 0) AS anomali_tampil';
            $pilih[] = 'COUNT(*) FILTER (WHERE r.anomali_tampil IS NULL) AS belum_dihitung';
        }
        $s = (clone $q)->selectRaw(implode(', ', $pilih))->first();
        $n = fn (string $kolom): int => (int) ($s->{$kolom} ?? 0);

        $totalBidang = $n('total');
        $bidangSehat = $n('sehat');
        $bidangAnomali = $n('anomali');

        // DEFINISI DASHBOARD: "anomali" = bidang yang punya MINIMAL SATU dari 7 jenis yang ditampilkan.
        // Bidang yang HANYA bertipe duplikat (ID/NIB/geometri) tidak dihitung anomali di dashboard,
        // supaya Total Anomali cocok dengan daftar kategori. (Status di database tidak diubah.)
        // NULL pada anomali_tampil = ringkasan belum dibangun ulang -> pakai status_anomali seperti dulu.
        $tampilSiap = $adaAnomaliTampil && $n('belum_dihitung') === 0;
        $anomaliStatusDb = $bidangAnomali;
        if ($tampilSiap) {
            $bidangAnomali = $n('anomali_tampil');
            $bidangSehat = $totalBidang - $bidangAnomali;
        }

        $pct = fn (int $bagian, int $total) => $total > 0 ? round($bagian / $total * 100, 2) : 0.0;

        $summary = [
            'total_bidang' => $totalBidang,
            'bidang_sehat' => $bidangSehat,
            'bidang_sehat_pct' => $pct($bidangSehat, $totalBidang),
            'bidang_anomali' => $bidangAnomali,
            'bidang_anomali_pct' => $pct($bidangAnomali, $totalBidang),
        ];

        $distribusiAnomali = collect(ShpFeature::labelJenisAnomaliDashboard())
            ->map(function ($label, $kode) use ($n, $bidangAnomali, $pct) {
                $jumlah = isset(ShpFeature::KOLOM_JENIS_ANOMALI[$kode]) ? $n('j_'.$kode) : 0;

                return [
                    'nama' => $label,
                    'kode' => $kode,
                    'warna' => self::WARNA_JENIS_ANOMALI[$kode] ?? '#94A3B8',
                    'jumlah' => $jumlah,
                    'persentase' => $pct($jumlah, $bidangAnomali),
                ];
            })
            ->sortByDesc('jumlah')
            ->values();

        // Rekonsiliasi "Total Anomali" vs jumlah per jenis (NULL = ringkasan belum dibangun ulang).
        $rekonsiliasi = $tampilSiap
            ? $this->rekonsiliasiAnomali($bidangAnomali, $n('anomali_tampil'), (int) $distribusiAnomali->sum('jumlah'), $anomaliStatusDb)
            : null;

        // Tren 12 bulan terakhir (per bulan impor) — dari kolom `bulan` ringkasan.
        $trendMentah = (clone $q)
            ->where('r.bulan', '>=', now()->subMonths(11)->startOfMonth()->toDateString())
            ->groupBy('r.bulan')
            ->selectRaw('r.bulan, COALESCE(SUM(r.total), 0) AS total, COALESCE(SUM(r.sehat), 0) AS sehat, COALESCE(SUM(r.anomali), 0) AS anomali'
                .($tampilSiap ? ', COALESCE(SUM(r.anomali_tampil), 0) AS anomali_tampil' : ''))
            ->get()
            ->keyBy(fn ($b) => substr((string) $b->bulan, 0, 7));

        $trend = collect(range(0, 11))
            ->map(function (int $i) use ($trendMentah, $tampilSiap) {
                $tanggal = now()->subMonths(11 - $i)->startOfMonth();
                $periode = $tanggal->format('Y-m');
                $baris = $trendMentah->get($periode);

                $anomaliBulan = (int) ($tampilSiap ? ($baris->anomali_tampil ?? 0) : ($baris->anomali ?? 0));
                $sehatBulan = $tampilSiap ? max(0, (int) ($baris->total ?? 0) - $anomaliBulan) : (int) ($baris->sehat ?? 0);

                return [
                    'bulan' => $tanggal->format('M'),
                    'periode' => $periode,
                    'bidang_sehat' => $sehatBulan,
                    'bidang_anomali' => $anomaliBulan,
                ];
            })
            ->values();

        $og = function (string $kode, string $label, ?string $prefiks = null) use ($n): array {
            $prefiks ??= "og_{$kode}";
            $total = $n("{$prefiks}_total");
            $manual = $n("{$prefiks}_manual");
            $otomatis = $n("{$prefiks}_otomatis");

            return [
                'label' => $label,
                'total' => $total,
                'manual' => $manual,
                'otomatis' => $otomatis,
                'lainnya' => max(0, $total - $manual - $otomatis),
            ];
        };
        $overlapGap = $og('overlap_gap', 'Overlap-gap', 'og_lain');
        $overlap = $og('overlap', 'Overlap');
        $gap = $og('gap', 'Gap');

        return response()->json([
            'summary' => $summary,
            'distribusi_anomali' => $distribusiAnomali,
            'rekonsiliasi_anomali' => $rekonsiliasi,
            'rincian_titik' => [
                'total' => $overlapGap['total'] + $overlap['total'] + $gap['total'],
                'overlap_gap' => $overlapGap,
                'overlap' => $overlap,
                'gap' => $gap,
            ],
            'rincian_bidang_tdk_tepat' => [
                'total' => $n('tt_sistematik') + $n('tt_non_sistematik'),
                'sistematik' => $n('tt_sistematik'),
                'non_sistematik' => $n('tt_non_sistematik'),
                // Bidang tidak tepat yang keterangannya tidak memuat token sistematik/non-sistematik.
                'tanpa_keterangan' => max(0, $n('j_bidang_tdk_tepat') - $n('tt_sistematik') - $n('tt_non_sistematik')),
            ],
            'rincian_duplikat' => [
                'id_duplikat' => ['baris' => $n('j_id_duplikat'), 'grup' => $n('dup_id_grup')],
                'nib_duplikat' => ['baris' => $n('j_nib_duplikat'), 'grup' => $n('dup_nib_grup')],
                'geometri_duplikat' => ['baris' => $n('j_geometri_duplikat'), 'grup' => $n('dup_geometri_grup')],
            ],
            'trend_anomali' => $trend,
            'checker_info' => $this->checkerInfoRingkasan($user, $cleansing),
            'akurasi' => $this->akurasiValidasi($request, $user, $isAdmin),
        ]);
    }

    /**
     * Data duplikat untuk jalur hitung langsung: jumlah BARIS yang ditandai + jumlah GRUP kembarnya
     * (grup dihitung per dataset: ID/NIB/geometri sama di project berbeda dianggap grup berbeda).
     * Bentuknya sama dengan `rincian_duplikat` di jalur ringkasan.
     */
    private function rincianDuplikat($base): array
    {
        $jenis = [
            'id_duplikat' => ['anomali_id_duplikat', 'grup_duplikat'],
            'nib_duplikat' => ['anomali_nib_duplikat', 'grup_nib'],
            'geometri_duplikat' => ['anomali_geometri_duplikat', 'grup_geometri'],
        ];

        $select = [];
        foreach ($jenis as $kode => [$flag, $grup]) {
            $select[] = "COUNT(*) FILTER (WHERE {$flag}) AS {$kode}_baris";
            $select[] = "COUNT(DISTINCT (dataset_id, {$grup})) FILTER (WHERE {$flag} AND {$grup} IS NOT NULL) AS {$kode}_grup";
        }

        $baris = (clone $base)->reorder()->selectRaw(implode(', ', $select))->first();

        $hasil = [];
        foreach (array_keys($jenis) as $kode) {
            $hasil[$kode] = [
                'baris' => (int) ($baris->{$kode.'_baris'} ?? 0),
                'grup' => (int) ($baris->{$kode.'_grup'} ?? 0),
            ];
        }

        return $hasil;
    }

    /**
     * Rekonsiliasi di dashboard. "Total Anomali" = bidang dengan >=1 dari 7 jenis yang tampil, jadi:
     *   jumlah semua baris kategori = total_anomali + kelebihan_multi_jenis
     *  - kelebihan_multi_jenis   : satu bidang punya >1 jenis, terhitung di >1 baris.
     *  - duplikat_dikecualikan   : bidang berstatus anomali di database yang HANYA bertipe duplikat
     *                              (ID/NIB/geometri); tidak dihitung anomali di dashboard.
     */
    private function rekonsiliasiAnomali(int $totalAnomali, int $anomaliTampil, int $jumlahPerJenis, int $anomaliStatusDb): array
    {
        return [
            'total_anomali' => $totalAnomali,
            'jumlah_per_jenis' => $jumlahPerJenis,
            'kelebihan_multi_jenis' => max(0, $jumlahPerJenis - $anomaliTampil),
            'duplikat_dikecualikan' => max(0, $anomaliStatusDb - $anomaliTampil),
        ];
    }

    /**
     * Sumber data yang dipilih di Beranda (query `sumber_data`):
     *  - 'cleansing' (DEFAULT) -> Data Cleansing = tabel shp_persil_cleansing
     *  - 'sebelum'             -> Data Sebelum Cleansing = shp_features (checker) / shp_features_validasi (validator)
     *
     * Data Cleansing hanya milik jalur CHECKER (hasil PARADIGM-A masuk ke shp_persil_cleansing,
     * bukan ke validator). Jadi user bertipe VALIDATOR SELALU memakai sumber 'sebelum' (tabel
     * shp_features_validasi) apa pun nilai `sumber_data` yang dikirim — kalau tidak, Beranda
     * validator akan menampilkan data cleansing yang sama persis dengan Beranda checker.
     */
    private function pakaiCleansing(Request $request): bool
    {
        if ($request->user()?->isValidator()) {
            return false;
        }

        return $request->input('sumber_data', 'cleansing') !== 'sebelum';
    }

    /**
     * Ringkasan siap dipakai: tabelnya ada DAN sudah pernah diisi. Untuk sumber cleansing,
     * harus sudah ada baris ringkasan 'cleansing' — kalau belum (data cleansing diimpor sebelum
     * sumber ini ada & belum menjalankan `php artisan beranda:bangun-ringkasan`), jatuh ke
     * perhitungan langsung dari shp_persil_cleansing supaya Beranda tidak tampil kosong.
     */
    private function ringkasanSiap(bool $cleansing = false): bool
    {
        if (! Schema::hasTable(RingkasanBeranda::TABEL)) {
            return false;
        }

        $q = DB::table(RingkasanBeranda::TABEL);
        if ($cleansing) {
            $q->where('sumber', 'cleansing');
        }

        return $q->exists();
    }

    /** Sumber ringkasan yang boleh dilihat user (sejalan dengan modelClasses()). */
    private function sumberRingkasan($user, bool $cleansing = false): array
    {
        if ($cleansing) {
            return ['cleansing'];
        }
        if ($user?->isChecker() || $user?->isOperator()) {
            return ['checker'];
        }
        if ($user?->isValidator()) {
            return ['validasi'];
        }

        return ['checker', 'validasi'];
    }

    /** Query dasar tabel ringkasan + isolasi kantah + filter dataset_id (sejalan dengan queryGabungan()). */
    private function queryRingkasan(Request $request, $user, bool $isAdmin): Builder
    {
        $q = DB::table(RingkasanBeranda::TABEL.' as r')
            ->join('shp_datasets as d', 'd.id', '=', 'r.dataset_id')
            ->whereIn('r.sumber', $this->sumberRingkasan($user, $this->pakaiCleansing($request)));

        if (! $isAdmin) {
            $q->where('d.kantah_id', $user?->kantah_id);
        }

        if ($request->filled('dataset_id')) {
            $q->where('r.dataset_id', $request->integer('dataset_id'));
        }

        return $q;
    }

    /** Versi checkerInfo() yang membaca ringkasan (Total Diperiksa & Terakhir Update milik kantah user). */
    private function checkerInfoRingkasan($user, bool $cleansing = false): ?array
    {
        if (! $user?->isChecker()) {
            return null;
        }

        $agg = DB::table(RingkasanBeranda::TABEL.' as r')
            ->join('shp_datasets as d', 'd.id', '=', 'r.dataset_id')
            ->where('r.sumber', $cleansing ? 'cleansing' : 'checker')
            ->where('d.kantah_id', $user->kantah_id)
            ->selectRaw('COALESCE(SUM(r.total), 0) AS total, MAX(r.terakhir_update) AS terakhir_update')
            ->first();

        $kantah = $user->kantah_id
            ? DB::table('kantah')->where('id', $user->kantah_id)->first()
            : null;

        return [
            'nama' => $user->name,
            'role' => 'Checker',
            'kantah_kode' => $kantah->kode ?? null,
            'kantah_nama' => $kantah->nama ?? null,
            'wilayah' => $kantah->wilayah ?? null,
            'total_diperiksa' => (int) ($agg->total ?? 0),
            'terakhir_update' => ($agg->terakhir_update ?? null)
                ? \Illuminate\Support\Carbon::parse($agg->terakhir_update)->toIso8601String()
                : null,
        ];
    }

    /**
     * Perhitungan LANGSUNG lama (belasan agregat di atas shp_features[_validasi]).
     * Hanya dipakai sebagai cadangan selama ringkasan belum siap — lihat index().
     */
    private function hitungLangsung(Request $request): JsonResponse
    {
        $user = $request->user();
        $isAdmin = $user && $user->isAdmin();

        // Query dasar: GABUNGAN shp_features (checker) + shp_features_validasi
        // (validator) yang boleh dilihat user ini — filter isolasi kantah &
        // dataset_id diterapkan ke MASING-MASING tabel sebelum di-UNION ALL
        // (lihat queryGabungan()), sama persis pola isolasinya dengan
        // PetaController::terapkanFilterUmum(). Hasilnya query builder biasa
        // (bukan Eloquent), tapi tetap mendukung where/count/groupBy/get
        // seperti sebelumnya, jadi seluruh kode agregat di bawah ini tidak
        // perlu berubah bentuk.
        $base = $this->queryGabungan($request, $user, $isAdmin);

        $totalBidang = (clone $base)->count();
        $bidangSehat = (clone $base)->where('status_anomali', 'sehat')->count();
        $bidangAnomali = (clone $base)->where('status_anomali', 'anomali')->count();

        $pct = fn (int $bagian, int $total) => $total > 0 ? round($bagian / $total * 100, 2) : 0.0;

        $summary = [
            'total_bidang' => $totalBidang,
            'bidang_sehat' => $bidangSehat,
            'bidang_sehat_pct' => $pct($bidangSehat, $totalBidang),
            'bidang_anomali' => $bidangAnomali,
            'bidang_anomali_pct' => $pct($bidangAnomali, $totalBidang),
        ];

        // Distribusi per jenis anomali — pakai kolom boolean scalar
        // (ShpFeature::KOLOM_JENIS_ANOMALI), satu sumber kebenaran yang sama
        // dipakai CQL_FILTER WMS di halaman Peta.
        $distribusiAnomali = collect(ShpFeature::labelJenisAnomaliDashboard())
            ->map(function ($label, $kode) use ($base, $bidangAnomali, $pct) {
                $kolom = ShpFeature::KOLOM_JENIS_ANOMALI[$kode] ?? null;
                $jumlah = $kolom ? (clone $base)->where($kolom, true)->count() : 0;

                return [
                    'nama' => $label,
                    'kode' => $kode,
                    'warna' => self::WARNA_JENIS_ANOMALI[$kode] ?? '#94A3B8',
                    'jumlah' => $jumlah,
                    'persentase' => $pct($jumlah, $bidangAnomali),
                ];
            })
            ->sortByDesc('jumlah')
            ->values();

        $flagTampil = array_values(array_diff_key(ShpFeature::KOLOM_JENIS_ANOMALI, array_flip(ShpFeature::JENIS_DUPLIKAT)));
        $anomaliTampil = (clone $base)->where('status_anomali', 'anomali')
            ->where(function ($w) use ($flagTampil) {
                foreach ($flagTampil as $kolom) {
                    $w->orWhere($kolom, true);
                }
            })->count();
        $rekonsiliasi = $this->rekonsiliasiAnomali($anomaliTampil, $anomaliTampil, (int) $distribusiAnomali->sum('jumlah'), $bidangAnomali);
        $summary['bidang_anomali'] = $anomaliTampil;
        $summary['bidang_anomali_pct'] = $pct($anomaliTampil, $totalBidang);
        $summary['bidang_sehat'] = $totalBidang - $anomaliTampil;
        $summary['bidang_sehat_pct'] = $pct($totalBidang - $anomaliTampil, $totalBidang);

        // Tren bulanan — dihitung dari tanggal impor (created_at) 12 bulan
        // terakhir, karena shp_features tidak menyimpan "tanggal temuan"
        // terpisah dari tanggal diimpor. SEKARANG mengembalikan DUA seri
        // sekaligus per bulan (bidang_sehat & bidang_anomali), bukan cuma
        // anomali saja — dipakai chart FE untuk 2 garis/bar: hijau (sehat)
        // & merah (anomali).
        $trendMentah = (clone $base)
            ->select(
                DB::raw("to_char(created_at, 'YYYY-MM') as periode"),
                'status_anomali',
                DB::raw('COUNT(*) as jumlah')
            )
            ->where('created_at', '>=', now()->subMonths(11)->startOfMonth())
            ->groupBy('periode', 'status_anomali')
            ->get();

        // Bangun 12 bulan berurutan secara EKSPLISIT (bukan hanya dari bulan
        // yang punya baris di DB) — supaya bulan yang kebetulan nihil data
        // tetap muncul di chart dengan angka 0, bukan hilang/meloncat.
        $trend = collect(range(0, 11))
            ->map(function (int $i) use ($trendMentah) {
                $tanggal = now()->subMonths(11 - $i)->startOfMonth();
                $periode = $tanggal->format('Y-m');
                $baris = $trendMentah->where('periode', $periode);

                $ambil = fn (string $status) => (int) ($baris->firstWhere('status_anomali', $status)->jumlah ?? 0);

                return [
                    'bulan' => $tanggal->format('M'),
                    'periode' => $periode,
                    'bidang_sehat' => $ambil('sehat'),
                    'bidang_anomali' => $ambil('anomali'),
                ];
            })
            ->values();

        return response()->json([
            'summary' => $summary,
            'distribusi_anomali' => $distribusiAnomali,
            'rekonsiliasi_anomali' => $rekonsiliasi,
            // Rincian overlap/gap (manual/otomatis) dihitung dari BIDANG (kolom keterangan), bukan titik.
            'rincian_titik' => ShpFeature::rekapOverlapGapKeterangan($base),
            // Rincian bidang tidak tepat (sistematik / non-sistematik) — chevron kategori "Bidang tidak tepat".
            'rincian_bidang_tdk_tepat' => ShpFeature::rekapSifatBidTdkTepat($base),
            'rincian_duplikat' => $this->rincianDuplikat($base),
            'trend_anomali' => $trend,
            // Panel "User Checker" (kartu profil kanan-bawah di beranda) —
            // null kalau user yang login bukan checker (mis. admin/validator),
            // FE menyembunyikan kartunya kalau null.
            'checker_info' => $this->checkerInfo($user, $this->pakaiCleansing($request)),
            // Panel "Overall Accuracy" (donut) — membandingkan baris
            // shp_features_validasi terhadap shp_features asal yang
            // divalidasinya. Lihat catatan ASUMSI di akurasiValidasi().
            'akurasi' => $this->akurasiValidasi($request, $user, $isAdmin),
        ]);
    }

    /**
     * Data kartu "User Checker" — profil ringkas checker yang sedang login
     * beserta ringkasan pekerjaannya (dipakai kartu kanan-bawah di beranda,
     * lihat gambar referensi desain: nama, role, wilayah tugas, total bidang
     * yang sudah diperiksa, & kapan terakhir dia mengimpor/mengubah data).
     *
     * CATATAN SKEMA (dikonfirmasi dari migrasi create_kantah_table &
     * create_users_table): tabel `users` TIDAK punya kolom `desa`/
     * `kecamatan`/`kabupaten` sama sekali. Wilayah kerja disimpan di tabel
     * `kantah` — TAPI cuma SATU kolom teks bebas `wilayah` (mis. "Kota
     * Cimahi" atau "Padasuka"), bukan tiga level administratif terpisah,
     * karena cakupan kerja satu kantah bisa berupa level kota/kabupaten ATAU
     * level kecamatan/kelurahan (lihat komentar di migrasinya).
     *
     * Data kantah di sini diambil LANGSUNG lewat query ke tabel `kantah`
     * pakai `kantah_id` milik user (bukan lewat relasi Eloquent
     * `$user->kantah()`) — supaya tidak bergantung pada relasi itu ada/tidak
     * ada atau namanya cocok di model User; selama kolom `kantah_id` user
     * terisi & baris kantah-nya ada, datanya pasti muncul.
     *
     * "Total Diperiksa" & "Terakhir Update" tetap dihitung dari
     * shp_features MILIK KANTAH user ini saja (pola isolasi sama dengan
     * queryGabungan), BUKAN dari seluruh sistem.
     */
    private function checkerInfo($user, bool $cleansing = false): ?array
    {
        if (! $user?->isChecker()) {
            return null;
        }

        $agg = ($cleansing ? ShpPersilCleansing::query() : ShpFeature::query())
            ->punyaGeometri()
            ->whereHas('dataset', fn ($q) => $q->where('kantah_id', $user->kantah_id))
            ->selectRaw('COUNT(*) as total, MAX(updated_at) as terakhir_update')
            ->first();

        $kantah = $user->kantah_id
            ? DB::table('kantah')->where('id', $user->kantah_id)->first()
            : null;

        return [
            'nama' => $user->name,
            'role' => 'Checker',
            'kantah_kode' => $kantah->kode ?? null,
            'kantah_nama' => $kantah->nama ?? null,
            'wilayah' => $kantah->wilayah ?? null,
            'total_diperiksa' => (int) ($agg->total ?? 0),
            'terakhir_update' => optional($agg?->terakhir_update)->toIso8601String(),
        ];
    }

    /**
     * Data kartu "Overall Accuracy" di beranda — diambil dari riwayat
     * validasi milik kantah (tabel validasi_riwayats, direkap otomatis tiap
     * kali menu "Validator" berhasil membandingkan dua project & menghitung
     * confusion matrix-nya, lihat ValidatorController::simpanRiwayat()).
     *
     * SEBELUMNYA method ini mengasumsikan shp_features_validasi punya kolom
     * FK `shp_feature_id` yang menunjuk balik ke baris shp_features — kolom
     * itu TIDAK PERNAH ada di skema (lihat migrasi
     * create_shp_features_validasi_table, checker & validator memang
     * disimpan sebagai dua tabel independen, dicocokkan lewat NIB/geometry
     * saat dibandingkan, bukan lewat FK permanen), jadi kartu ini SELALU
     * menampilkan "Data belum tersedia".
     *
     * REVISI 1: versi awal HANYA mengambil baris riwayat TERBARU secara
     * mutlak (satu kali perbandingan Project A vs Project B saja) — jadi
     * angka "Overall Accuracy" TIDAK mewakili keseluruhan kantah kalau
     * kantah itu punya lebih dari satu pasangan project yang pernah
     * divalidasi.
     *
     * REVISI 2 (perbaikan dari REVISI 1): sempat diganti jadi SUM SEMUA
     * baris riwayat tanpa pandang bulu — ternyata ini BUG juga, karena satu
     * pasangan project (kode_a+kode_b) yang sama bisa saja divalidasi
     * BERULANG KALI (mis. petugas menjalankan ulang menu Validator berkali-
     * kali untuk pasangan project yang sama), dan tiap kali berhasil selalu
     * direkam sebagai baris riwayat BARU (lihat simpanRiwayat() — disimpan
     * "tiap kali analitik berhasil dihitung, bukan hanya sekali"). Kalau
     * semua baris itu ikut dijumlahkan, total bidang yang dihitung bisa
     * berkali-lipat dari jumlah bidang tanah yang SEBENARNYA ada di kantah
     * (mis. kantah cuma punya ~1.000 bidang tapi validasi dijalankan 10x
     * untuk pasangan project yang sama -> muncul seolah 10.000 bidang).
     *
     * FIX: kelompokkan riwayat per PASANGAN PROJECT (kode_a + kode_b, bukan
     * dataset_a_id/dataset_b_id karena keduanya nullable begitu project
     * aslinya dihapus — lihat migrasi validasi_riwayats), lalu untuk
     * masing-masing pasangan HANYA ambil baris TERBARU-nya saja (rerun
     * sebelumnya untuk pasangan yang sama diabaikan, dianggap sudah
     * digantikan oleh hasil terbarunya). Baru SETELAH itu baris-baris
     * terbaru-per-pasangan tsb dijumlahkan — supaya angka akhirnya benar-
     * benar mewakili "seluruh pasangan project yang pernah divalidasi di
     * kantah ini, masing-masing dihitung SEKALI dengan hasil TERBARUNYA",
     * bukan seluruh histori rerun.
     *
     * CATATAN PENTING soal ARTI "benar/salah" di sini (supaya angka 95% dkk
     * tidak disalahpahami sebagai "95% bidang bebas anomali"): `total_benar`
     * = TP + TN dari confusion matrix (lihat
     * paradigma-api app/services/validasi/metrics.py::hitung_metrik_biner()) —
     * mencakup DUA jenis kecocokan: (1) checker & validator SAMA-SAMA
     * menandai anomali (tumpang_tindih / TP), DAN (2) checker & validator
     * SAMA-SAMA menandai sehat (sehat_keduanya / TN). Jadi ini "tingkat
     * kesepakatan checker vs validator" ala akurasi klasifikasi biner —
     * BUKAN murni "persentase bidang non-anomali". Karena mayoritas bidang
     * di data nyata memang berstatus SEHAT di kedua sisi (TN mendominasi
     * populasi), angkanya wajar terlihat tinggi (mis. 90-95%) walau
     * jumlah anomali yang betul-betul disepakati (TP) jauh lebih kecil —
     * lihat juga `persentase_kesesuaian_anomali` di menu Validator untuk
     * angka versi KHUSUS anomali saja (tidak ikut menghitung TN) kalau ingin
     * mengukur akurasi deteksi anomalinya secara terpisah.
     */
    private function akurasiValidasi(Request $request, $user, bool $isAdmin): array
    {
        $kosong = [
            'benar' => null, 'salah' => null, 'total' => null, 'persentase' => null,
            'jumlah_validasi' => 0, 'terakhir_dihitung' => null,
            // Confusion matrix (TP/FP/FN/TN) & metrik turunannya (precision/
            // recall/F1/specificity/NPV) — dijumlahkan dari `analitik.keseluruhan`
            // tiap baris terbaru-per-pasangan (lihat blok penjumlahan di bawah),
            // dipakai kartu "Overall Accuracy (Detail)" di beranda supaya bisa
            // menampilkan confusion matrix & "Metrik Lainnya" tanpa memanggil
            // ulang service Python. Null kalau belum ada riwayat sama sekali.
            'tp' => null, 'fp' => null, 'fn' => null, 'tn' => null,
            'precision' => null, 'recall' => null, 'f1' => null,
            'specificity' => null, 'npv' => null, 'tingkat_kesalahan' => null,
            'akurasi_per_jenis' => [], 'non_anomali' => null,
        ];

        $query = ValidasiRiwayat::query()->whereNotNull('overall_accuracy');

        if (! $isAdmin) {
            $query->where('kantah_id', $user?->kantah_id);
        }

        if ($request->filled('dataset_id')) {
            $datasetId = $request->integer('dataset_id');
            $query->where(function ($q) use ($datasetId) {
                $q->where('dataset_a_id', $datasetId)->orWhere('dataset_b_id', $datasetId);
            });
        }

        // Ambil ID baris TERBARU untuk tiap pasangan (kode_a, kode_b) —
        // rerun lama untuk pasangan yang sama tidak ikut dihitung, supaya
        // total bidang tidak berkali-lipat dari jumlah bidang yang
        // sebenarnya ada di kantah (lihat catatan REVISI 2 di atas).
        $idTerbaruPerPasangan = (clone $query)
            ->selectRaw('MAX(id) as id')
            ->groupBy('kode_a', 'kode_b')
            ->pluck('id');

        if ($idTerbaruPerPasangan->isEmpty()) {
            return $kosong;
        }

        $rekap = ValidasiRiwayat::query()
            ->whereIn('id', $idTerbaruPerPasangan)
            ->selectRaw('COUNT(*) as jumlah, SUM(total_benar) as total_benar, SUM(total_salah) as total_salah, MAX(created_at) as terakhir')
            ->first();

        $benar = (int) ($rekap->total_benar ?? 0);
        $salah = (int) ($rekap->total_salah ?? 0);
        $total = $benar + $salah;

        // Jumlahkan TP/FP/FN/TN dari `analitik.keseluruhan` MAUPUN dari
        // `analitik.per_jenis` (JSON, hasil service Python — lihat
        // hitung_metrik_biner() & compute_validator_confusion()) tiap baris
        // terbaru-per-pasangan yang sama dengan yang dipakai di atas —
        // dipakai kartu "Overall Accuracy" (confusion matrix + Metrik
        // Lainnya) DAN tabel "Akurasi Per Jenis Anomali" di beranda.
        // Diambil manual per baris (bukan SQL SUM) karena semuanya ada di
        // dalam kolom JSON, bukan kolom tersendiri.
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

        // Rumus sama persis dengan hitung_metrik_biner() di Python
        // (validasi_engine.py) supaya angkanya konsisten dengan menu
        // Validator — ditambah Specificity (TN/(TN+FP)) & NPV (TN/(TN+FN))
        // yang belum dihitung di sana.
        $precision = ($tp + $fp) > 0 ? $tp / ($tp + $fp) : null;
        $recall = ($tp + $fn) > 0 ? $tp / ($tp + $fn) : null;
        $f1 = ($precision !== null && $recall !== null && ($precision + $recall) > 0)
            ? (2 * $precision * $recall) / ($precision + $recall) : null;
        $specificity = ($tn + $fp) > 0 ? $tn / ($tn + $fp) : null;
        $npv = ($tn + $fn) > 0 ? $tn / ($tn + $fn) : null;

        // Tabel "Akurasi Per Jenis Anomali": untuk tiap 7 jenis anomali
        // tetap (ShpFeature::LABEL_JENIS_ANOMALI), total/benar/salah
        // dihitung SATU-LAWAN-SEMUA (tp vs fp+fn) TANPA TN — beda dengan
        // confusion matrix keseluruhan di atas — karena TN per jenis
        // didominasi populasi bidang yang sama sekali tidak relevan dengan
        // jenis itu (angkanya jadi sangat besar & tidak informatif kalau
        // dimasukkan), sama seperti pola tabel "Ketepatan per Jenis
        // Anomali" di Laporancetakvalidator.jsx. Diurutkan dari total data
        // terbesar supaya jenis paling dominan tampil di atas.
        $akurasiPerJenis = collect(ShpFeature::labelJenisAnomaliDashboard())
            ->map(function (string $label, string $kode) use ($perJenisAgg) {
                $agg = $perJenisAgg[$kode] ?? ['tp' => 0, 'fp' => 0, 'fn' => 0];
                $benar = $agg['tp'];
                $salah = $agg['fp'] + $agg['fn'];
                $totalJenis = $benar + $salah;

                return [
                    'kode' => $kode,
                    'label' => $label,
                    'total' => $totalJenis,
                    'benar' => $benar,
                    'salah' => $salah,
                    'akurasi' => $totalJenis > 0 ? round($benar / $totalJenis * 100, 2) : null,
                ];
            })
            ->sortByDesc('total')
            ->values()
            ->all();

        // Baris "Non Anomali" (di luar 7 jenis anomali) — diambil dari sisi
        // "Non Anomali" confusion matrix KESELURUHAN (checker bilang non
        // anomali): benar = TN (checker & validator sama-sama non anomali),
        // salah = FN (checker bilang non anomali, validator bilang
        // anomali). Akurasinya otomatis sama dengan NPV di atas.
        $nonAnomaliTotal = $fn + $tn;
        $nonAnomali = [
            'kode' => 'non_anomali',
            'label' => 'Non Anomali',
            'total' => $nonAnomaliTotal,
            'benar' => $tn,
            'salah' => $fn,
            'akurasi' => $nonAnomaliTotal > 0 ? round($tn / $nonAnomaliTotal * 100, 2) : null,
        ];

        return [
            'benar' => $benar,
            'salah' => $salah,
            'total' => $total,
            'persentase' => $total > 0 ? round($benar / $total * 100, 2) : null,
            // Berapa PASANGAN PROJECT (bukan berapa kali tombol validasi
            // ditekan) yang tergabung dalam akumulasi ini — dipakai FE
            // (OverallAccuracyCard) supaya jelas angka ini akumulasi
            // beberapa pasangan project, dihitung sekali per pasangan.
            'jumlah_validasi' => (int) $rekap->jumlah,
            'terakhir_dihitung' => $rekap->terakhir ? \Illuminate\Support\Carbon::parse($rekap->terakhir)->toIso8601String() : null,
            'tp' => $tp, 'fp' => $fp, 'fn' => $fn, 'tn' => $tn,
            'precision' => $precision !== null ? round($precision * 100, 2) : null,
            'recall' => $recall !== null ? round($recall * 100, 2) : null,
            'f1' => $f1 !== null ? round($f1 * 100, 2) : null,
            'specificity' => $specificity !== null ? round($specificity * 100, 2) : null,
            'npv' => $npv !== null ? round($npv * 100, 2) : null,
            'tingkat_kesalahan' => $total > 0 ? round($salah / $total * 100, 2) : null,
            // Dipakai tabel "Akurasi Per Jenis Anomali" di beranda — lihat
            // catatan di atas blok pembentukannya.
            'akurasi_per_jenis' => $akurasiPerJenis,
            'non_anomali' => $nonAnomali,
        ];
    }

    /**
     * Kelas Model yang dipakai queryGabungan() — TERGANTUNG `type` user yang
     * login (lihat User::isChecker()/isValidator(), dimensi TERPISAH dari
     * isAdmin()/kantah_id yang mengatur isolasi per kantah):
     *  - checker   -> hanya lihat data yang mereka deteksi sendiri (shp_features)
     *  - validator -> hanya lihat data yang mereka verifikasi sendiri (shp_features_validasi)
     *  - admin / user tanpa type spesifik (mis. token API lama) -> tetap
     *    lihat GABUNGAN keduanya, supaya admin memantau semuanya sekaligus.
     */
    private function modelClasses($user, bool $cleansing = false): array
    {
        // Sumber "Data Cleansing": satu tabel khusus, tidak dibedakan checker/validator.
        if ($cleansing) {
            return [ShpPersilCleansing::class];
        }

        if ($user?->isChecker() || $user?->isOperator()) {
            return [ShpFeature::class];
        }

        if ($user?->isValidator()) {
            return [ShpFeatureValidasi::class];
        }

        return [ShpFeature::class, ShpFeatureValidasi::class];
    }

    /**
     * Membangun query shp_features dan/atau shp_features_validasi sesuai
     * modelClasses($user) di atas, dengan filter isolasi kantah & dataset_id
     * yang SAMA diterapkan ke tiap tabel SEBELUM digabung (bukan sesudahnya)
     * — supaya user role "kantah" tetap hanya melihat baris dari project
     * miliknya sendiri, persis seperti pola isolasi lama.
     *
     * Kalau modelClasses() cuma mengembalikan SATU kelas (checker/validator),
     * tidak ada UNION ALL sama sekali — query dari tabel itu saja langsung
     * dipakai sebagai subquery. Kalau dua kelas (admin), digabung lewat
     * UNION ALL seperti sebelumnya.
     *
     * Hasilnya query builder DB (bukan Eloquent) yang membungkus hasil
     * sebagai subquery ("gabungan_fitur") — dipilih ketimbang menggabung
     * koleksi PHP secara manual supaya count()/groupBy()/agregat lain di
     * index() di atas tetap dihitung langsung oleh database (benar & tidak
     * perlu ditulis dua kali untuk tiap angka).
     */
    private function queryGabungan(Request $request, $user, bool $isAdmin): Builder
    {
        $buatQuery = function (string $modelClass) use ($request, $user, $isAdmin) {
            $query = $modelClass::query()->punyaGeometri();

            if (! $isAdmin) {
                $query->whereHas('dataset', fn ($q) => $q->where('kantah_id', $user?->kantah_id));
            }

            if ($request->filled('dataset_id')) {
                $query->where('dataset_id', $request->integer('dataset_id'));
            }

            // WAJIB pakai daftar kolom eksplisit (bukan '*') supaya posisi
            // kolom kedua sisi UNION ALL cocok — lihat catatan lengkap di
            // ShpFeature::KOLOM_UNTUK_UNION.
            return $query->select(ShpFeature::KOLOM_UNTUK_UNION)->toBase();
        };

        $queries = array_map($buatQuery, $this->modelClasses($user, $this->pakaiCleansing($request)));

        $gabungan = array_shift($queries);
        foreach ($queries as $sisanya) {
            $gabungan = $gabungan->unionAll($sisanya);
        }

        return DB::query()->fromSub($gabungan, 'gabungan_fitur');
    }
}
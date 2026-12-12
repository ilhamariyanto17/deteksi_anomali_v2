<?php
// Verifikasi Tahap 7 (hasil dan ekspor) di SQLite in-memory dengan data sintetis.
// Angka rujukan (Wilson, RMSE, CE95, median, kappa, azimut) dihitung MANUAL terpisah (Python, implementasi independen)
// dan ditanam sebagai konstanta; bukan memanggil fungsi yang sama dua kali.
// Jalankan: php tests/Verifikasi/tahap7_sqlite.php        (SIMPAN_GPKG=1 menyalin hasil ekspor ke /tmp untuk dibuka dengan GDAL)
$ROOT = dirname(__DIR__, 2);
putenv('DB_CONNECTION=sqlite'); putenv('DB_DATABASE=:memory:');
$_ENV['DB_CONNECTION'] = 'sqlite'; $_ENV['DB_DATABASE'] = ':memory:';
require $ROOT.'/vendor/autoload.php';
$app = require $ROOT.'/bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();

use Illuminate\Support\Facades\{Schema, DB};
use Illuminate\Database\Schema\Blueprint;
use App\Models\{User, Kantah, TitikLapangan};
use App\Support\JenisPenilaian;
use App\Support\Penilaian\{Statistik, Tm3, GeoPackage};
use App\Services\Penilaian\{PenilaianKantahService, EksporService};
use App\Services\Sampling\SamplingKantahService;
use Laravel\Sanctum\Sanctum;

config(['database.default' => 'sqlite', 'database.connections.sqlite.database' => ':memory:']);
DB::purge(); DB::statement('PRAGMA foreign_keys=ON');
$ok = 0; $fail = 0;
function t($n, $c) { global $ok, $fail; if ($c) { $ok++; echo "  OK   $n\n"; } else { $fail++; echo "  GAGAL $n\n"; } }
function dekat($a, $b, $tol = 0.0006) { return $a !== null && abs($a - $b) <= $tol; }
function wil($w, $p, $lo, $hi, $n) { return $w !== null && $w['n'] === $n && dekat($w['p'], $p, 1e-5) && dekat($w['lo'], $lo, 1e-5) && dekat($w['hi'], $hi, 1e-5); }
require __DIR__.'/_sintetis.php';

$respon = function (?User $u, string $uri) use ($app) {
    if ($u) { Sanctum::actingAs($u, ['*']); } else { app('auth')->forgetGuards(); }
    return $app->make(Illuminate\Contracts\Http\Kernel::class)->handle(Illuminate\Http\Request::create($uri, 'GET', [], [], [], ['HTTP_ACCEPT' => 'application/json']));
};
$panggil = function (?User $u, string $metode, string $uri, array $body = []) use ($app) {
    if ($u) { Sanctum::actingAs($u, ['*']); } else { app('auth')->forgetGuards(); }
    $req = Illuminate\Http\Request::create($uri, $metode, $body, [], [], ['HTTP_ACCEPT' => 'application/json', 'CONTENT_TYPE' => 'application/json'], $body ? json_encode($body) : null);
    $res = $app->make(Illuminate\Contracts\Http\Kernel::class)->handle($req);
    return [$res->getStatusCode(), json_decode($res->getContent(), true), $res->getContent()];
};
// CSV -> [kolom[], baris[][kolom=>nilai]]
$bacaCsv = function (string $isi) {
    $b = fopen('php://memory', 'r+'); fwrite($b, str_starts_with($isi, "\xEF\xBB\xBF") ? substr($isi, 3) : $isi); rewind($b);
    $kolom = fgetcsv($b, 0, ',', '"', ''); $baris = [];
    while (($r = fgetcsv($b, 0, ',', '"', '')) !== false) { $baris[] = array_combine($kolom, $r); }
    return [$kolom, $baris];
};
$simpanGpkg = function ($res, string $nama) { $f = $res->getFile()->getPathname(); if (getenv('SIMPAN_GPKG')) { copy($f, "/tmp/$nama"); } return $f; };

echo "A. Statistik: angka rujukan dihitung manual\n";
t('median ganjil [3,1,2] = 2; genap [4,1,3,2] = 2,5; kosong = null', Statistik::median([3, 1, 2]) === 2.0 && Statistik::median([4, 1, 3, 2]) === 2.5 && Statistik::median([]) === null);
$a2 = Statistik::akurasiPosisi([3, -6], [4, 8]);
t('RMSE/CE95 dua vektor (3;4) dan (−6;8): 4,7434 / 6,3246 / 7,9057 / CE95 13,6832; median besar 7,5', $a2['n'] === 2 && dekat($a2['rmse_x'], 4.743416) && dekat($a2['rmse_y'], 6.324555) && dekat($a2['rmse_r'], 7.905694) && dekat($a2['ce95'], 13.683175) && $a2['median_besar'] === 7.5);
t('akurasiPosisi kosong -> null', Statistik::akurasiPosisi([], []) === null);
t('azimut: utara 0, timur 90, selatan 180, barat 270, (1;1) = 45', dekat(Statistik::azimut(0, 1), 0) && dekat(Statistik::azimut(1, 0), 90) && dekat(Statistik::azimut(0, -1), 180) && dekat(Statistik::azimut(-1, 0), 270) && dekat(Statistik::azimut(1, 1), 45));
t('nama arah: 0 utara, 45 timur laut, 169,7 selatan, 323,13 barat laut, 359 utara', Statistik::namaArah(0) === 'utara' && Statistik::namaArah(45) === 'timur laut' && Statistik::namaArah(169.7) === 'selatan' && Statistik::namaArah(323.13) === 'barat laut' && Statistik::namaArah(359) === 'utara');
$sb = collect(Statistik::sebaranArah([0, 1, 0, -1, 0], [1, 0, -1, 0, 0]))->pluck('jumlah', 'arah');
t('sebaran arah: utara/timur/selatan/barat masing-masing 1; vektor nol tidak punya arah', $sb['utara'] === 1 && $sb['timur'] === 1 && $sb['selatan'] === 1 && $sb['barat'] === 1 && $sb->sum() === 4);
t('amanSel: "=1+1","-5 m","+x","@a" diberi apostrof; angka, boolean, teks biasa tidak berubah', EksporService::amanSel('=1+1') === "'=1+1" && EksporService::amanSel('-5 m') === "'-5 m" && EksporService::amanSel('+x') === "'+x" && EksporService::amanSel('@a') === "'@a" && EksporService::amanSel("\t=x") === "'\t=x" && EksporService::amanSel(-2.5) === -2.5 && EksporService::amanSel(3) === 3 && EksporService::amanSel(true) === 1 && EksporService::amanSel(null) === '' && EksporService::amanSel('aman') === 'aman');
$gp = GeoPackage::titik(107.5, -6.9);
t('GeoPackageBinary: "GP", versi 0, flags 0x01, srs 4326, WKB Point little-endian, 29 byte', substr($gp, 0, 2) === 'GP' && ord($gp[2]) === 0 && ord($gp[3]) === 1 && unpack('V', substr($gp, 4, 4))[1] === 4326 && ord($gp[8]) === 1 && unpack('V', substr($gp, 9, 4))[1] === 1 && strlen($gp) === 29 && dekat(unpack('e', substr($gp, 13, 8))[1], 107.5, 1e-12));

echo "B. Akses ekspor, dan 404 sebelum ada batch\n";
$penilaiUser = User::find($pids[0]); [$sv1, $sv2, $sv3] = array_map(fn ($id) => User::find($id), $sids);
t('tanpa batch: ekspor kantah dan lapangan -> 404 dengan pesan', $respon($koor, '/api/ekspor?metode=kantah&format=csv')->getStatusCode() === 404 && $respon($koor, '/api/ekspor?metode=lapangan&format=gpkg')->getStatusCode() === 404);
t('tanpa login 401; penilai 403; surveyor 403', $respon(null, '/api/ekspor')->getStatusCode() === 401 && $respon($penilaiUser, '/api/ekspor')->getStatusCode() === 403 && $respon($sv1, '/api/ekspor?metode=lapangan')->getStatusCode() === 403);
t('metode/format tidak dikenal -> 422', $respon($koor, '/api/ekspor?metode=xx')->getStatusCode() === 422 && $respon($koor, '/api/ekspor?format=xlsx')->getStatusCode() === 422);

echo "C. Penilaian Kantah: rekap sesuai hitungan manual\n";
$sampling = app(SamplingKantahService::class); $svc = app(PenilaianKantahService::class);
$samp = $sampling->jalankan(['seed' => 20261026, 'target' => array_fill_keys(JenisPenilaian::semua(), 40), 'proporsi_kontrol' => 0.10, 'proporsi_ganda' => 0.15], $adm);
$kb = $samp['batch_id']; $J = JenisPenilaian::semua()[0];
$P = fn () => DB::table('penugasan_penilaian')->where('batch_id', $kb)->where('jenis', $J);
$grupGanda = $P()->where('is_ganda', true)->where('is_kontrol', false)->orderBy('id')->get()->groupBy('grup_klaim')->filter(fn ($g) => $g->count() === 2)->take(4)->values();
$single = $P()->where('is_ganda', false)->where('is_kontrol', false)->orderBy('id')->take(5)->get();
$kontrolK = $P()->where('is_kontrol', true)->orderBy('id')->take(3)->get();
t("data uji tersedia pada jenis $J: 4 grup ganda, 5 tunggal, 3 kontrol", $grupGanda->count() === 4 && $single->count() === 5 && $kontrolK->count() === 3);
$nilaiK = function ($row, string $keputusan, int $durasi, ?string $komentar = null) use ($svc) {
    DB::table('penugasan_penilaian')->where('id', $row->id)->update(['status_antrian' => 'sedang', 'mulai_pada' => now()->subSeconds(120)]);
    $svc->nilai(User::find($row->penilai_id), 'K-'.$row->id, ['keputusan' => $keputusan, 'keyakinan' => 2, 'komentar' => $komentar, 'durasi_detik' => $durasi]);
};
// Ganda: (T,T) (T,B) (B,B) (T,T) -> kappa 0,5; keputusan resmi = yang pertama disimpan: T,T,B,T
foreach ([['terkonfirmasi', 'terkonfirmasi'], ['terkonfirmasi', 'bukan'], ['bukan', 'bukan'], ['terkonfirmasi', 'terkonfirmasi']] as $i => [$k1, $k2]) {
    $nilaiK($grupGanda[$i][0], $k1, 60); $nilaiK($grupGanda[$i][1], $k2, 60);
}
// Tunggal: T,T,B,ragu_dokumen,ragu_lapangan; durasi 3,4,5,60,60 (3 dan 4 < 5 detik = ditandai; 5 tepat di ambang = tidak)
$injeksi = '=HYPERLINK("http://contoh.invalid","klik")'; $banyak = "ada, koma dan \"kutip\"\nbaris kedua";
foreach ([['terkonfirmasi', 3, $injeksi], ['terkonfirmasi', 4, $banyak], ['bukan', 5, null], ['ragu_dokumen', 60, null], ['ragu_lapangan', 60, null]] as $i => [$k, $d, $kom]) { $nilaiK($single[$i], $k, $d, $kom); }
foreach (['terkonfirmasi', 'bukan', 'bukan'] as $i => $k) { $nilaiK($kontrolK[$i], $k, 60); }
[$st, $rk] = $panggil($koor, 'GET', '/api/penilaian/rekap');
$rj = collect($rk['per_jenis'])->firstWhere('jenis', $J);
t('dinilai 9 klaim unik (4 ganda + 5 tunggal); terkonfirmasi 5, bukan 2, ragu dok. 1, ragu lap. 1', $rj['dinilai'] === 9 && $rj['terkonfirmasi'] === 5 && $rj['bukan'] === 2 && $rj['ragu_dokumen'] === 1 && $rj['ragu_lapangan'] === 1);
t('tingkat konfirmasi 5/7 = 0,7143; Wilson 95% = 0,3589 – 0,9178 (ragu keluar dari penyebut)', wil($rj['tingkat_konfirmasi'], 0.714286, 0.358929, 0.917783, 7));
t('kappa antar-penilai (T,T)(T,B)(B,B)(T,T) = 0,5 dengan n_ganda = 4', dekat($rj['kappa'], 0.5, 1e-9) && $rj['n_ganda'] === 4);
t('kontrol: 3 dinilai, 1 ternyata anomali (FN); Wilson 1/3 = 0,0615 – 0,7923', $rj['kontrol_n'] === 3 && $rj['kontrol_anomali'] === 1 && wil($rj['fn_kontrol'], 0.333333, 0.06149, 0.792345, 3));
t('jenis lain tanpa penilaian: tingkat konfirmasi null (bukan 0%), kappa null', collect($rk['per_jenis'])->where('jenis', '!=', $J)->every(fn ($j) => $j['tingkat_konfirmasi'] === null && $j['kappa'] === null && $j['dinilai'] === 0));
t('ringkasan: klaim_dinilai 9, kontrol_dinilai 3, kontrol_anomali 1, pasangan 4', $rk['ringkasan']['klaim_dinilai'] === 9 && $rk['ringkasan']['kontrol_dinilai'] === 3 && $rk['ringkasan']['kontrol_anomali'] === 1 && $rk['ringkasan']['pasangan_ganda'] === 4);
t('penanda < 5 detik: tepat 2 (durasi 3 dan 4); durasi 5 TIDAK ditandai (ambang tegas)', count($rk['ditandai_cepat']) === 2 && collect($rk['ditandai_cepat'])->pluck('durasi_detik')->sort()->values()->all() === [3, 4]);
t('per penilai: Σ dinilai = 16 penilaian, Σ ditandai_cepat = 2', collect($rk['per_penilai'])->sum('dinilai') === 16 && collect($rk['per_penilai'])->sum('ditandai_cepat') === 2);
t('rekap tidak membuka rekap ke penilai (403) — tetap seperti tahap 3', $panggil($penilaiUser, 'GET', '/api/penilaian/rekap')[0] === 403);

echo "D. Ekspor Kantah: CSV\n";
$resK = $respon($koor, '/api/ekspor?metode=kantah&format=csv');
t('CSV: 200, text/csv UTF-8, lampiran bernama batch, BOM', $resK->getStatusCode() === 200 && str_starts_with($resK->headers->get('Content-Type'), 'text/csv') && str_contains($resK->headers->get('Content-Disposition'), "penilaian_kantah_$kb.csv") && str_starts_with($resK->getContent(), "\xEF\xBB\xBF"));
[$kol, $bar] = $bacaCsv($resK->getContent());
$nPeng = DB::table('penugasan_penilaian')->where('batch_id', $kb)->count();
t("satu baris per penugasan ($nPeng), termasuk yang belum dinilai", count($bar) === $nPeng && $resK->headers->get('X-Jumlah-Baris') == $nPeng);
t('kolom: batch_id…grup_klaim lalu lon, lat; tanpa kolom skor model', $kol[0] === 'batch_id' && array_slice($kol, -2) === ['lon', 'lat'] && in_array('is_kontrol', $kol, true) && ! in_array('confidence', $kol, true));
$bi = collect($bar)->firstWhere('klaim_id', 'K-'.$single[0]->id);
t('baris dinilai: keputusan, keyakinan 2, durasi 3, ditandai_cepat 1, disimpan_pada ISO 8601', $bi['keputusan'] === 'terkonfirmasi' && $bi['keyakinan'] === '2' && $bi['durasi_detik'] === '3' && $bi['ditandai_cepat'] === '1' && preg_match('/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d[+-]\d\d:\d\d$|Z$/', $bi['disimpan_pada']) === 1);
t('CSV injection: komentar "=HYPERLINK(...)" diawali apostrof sehingga tidak dieksekusi', $bi['komentar'] === "'".$injeksi);
$bm = collect($bar)->firstWhere('klaim_id', 'K-'.$single[1]->id);
t('komentar dengan koma, kutip, dan baris baru kembali utuh (round-trip CSV)', $bm['komentar'] === $banyak);
$bu = collect($bar)->first(fn ($r) => $r['keputusan'] === '');
t('baris belum dinilai: keputusan, durasi, ditandai_cepat kosong; status_antrian "belum"', $bu !== null && $bu['durasi_detik'] === '' && $bu['ditandai_cepat'] === '' && $bu['status_antrian'] === 'belum');
t('is_kontrol = 1 untuk tepat sebanyak bidang kontrol batch', collect($bar)->where('is_kontrol', '1')->count() === DB::table('penugasan_penilaian')->where('batch_id', $kb)->where('is_kontrol', true)->count());
$fitur = DB::table('shp_features')->where('id', $single[0]->feature_id)->first();
t('lon/lat = pusat bidang di shp_features', dekat((float) $bi['lon'], (float) $fitur->center_lng, 1e-6) && dekat((float) $bi['lat'], (float) $fitur->center_lat, 1e-6));
$tanpaKoord = DB::table('penugasan_penilaian as p')->leftJoin('shp_features as f', 'f.id', '=', 'p.feature_id')->where('p.batch_id', $kb)->where(fn ($q) => $q->whereNull('f.center_lat')->orWhereNull('f.center_lng'))->count();
t("bidang tanpa pusat ($tanpaKoord): lon/lat kosong di CSV, bukan 0 atau nilai ngawur", $tanpaKoord > 0 && collect($bar)->where('lon', '')->where('lat', '')->count() === $tanpaKoord);
t('?batch= batch yang tidak ada -> 404; batch eksplisit -> 200', $respon($koor, '/api/ekspor?metode=kantah&batch=XXX-999')->getStatusCode() === 404 && $respon($adm, "/api/ekspor?metode=kantah&batch=$kb")->getStatusCode() === 200);

echo "E. Ekspor Kantah: GeoPackage\n";
$resG = $respon($koor, '/api/ekspor?metode=kantah&format=gpkg');
$fg = $simpanGpkg($resG, 'uji_kantah.gpkg');
t('GPKG: 200, application/geopackage+sqlite3, lampiran .gpkg', $resG->getStatusCode() === 200 && str_contains($resG->headers->get('Content-Type'), 'geopackage') && str_contains($resG->headers->get('Content-Disposition'), "penilaian_kantah_$kb.gpkg"));
$pg = new PDO('sqlite:'.$fg);
t('application_id "GPKG" dan user_version 10300; integrity_check ok', $pg->query('PRAGMA application_id')->fetchColumn() == 1196444487 && $pg->query('PRAGMA user_version')->fetchColumn() == 10300 && $pg->query('PRAGMA integrity_check')->fetchColumn() === 'ok');
t('gpkg_contents: tabel penilaian_kantah, features, SRS 4326; gpkg_geometry_columns: POINT', $pg->query("SELECT data_type||srs_id FROM gpkg_contents WHERE table_name='penilaian_kantah'")->fetchColumn() === 'features4326' && $pg->query("SELECT geometry_type_name FROM gpkg_geometry_columns WHERE table_name='penilaian_kantah'")->fetchColumn() === 'POINT');
t("jumlah fitur = $nPeng; geometri titik pertama = pusat bidangnya", (int) $pg->query('SELECT COUNT(*) FROM penilaian_kantah')->fetchColumn() === $nPeng);
$rg = $pg->query("SELECT geom, nib, keputusan, durasi_detik FROM penilaian_kantah WHERE klaim_id='K-{$single[0]->id}'")->fetch(PDO::FETCH_ASSOC);
t('blob geom ter-decode ke lon/lat bidang; atribut keputusan & durasi sesuai', substr($rg['geom'], 0, 2) === 'GP' && dekat(unpack('e', substr($rg['geom'], 13, 8))[1], (float) $fitur->center_lng, 1e-9) && dekat(unpack('e', substr($rg['geom'], 21, 8))[1], (float) $fitur->center_lat, 1e-9) && $rg['keputusan'] === 'terkonfirmasi' && (int) $rg['durasi_detik'] === 3);
t('geom NULL pada GeoPackage persis untuk bidang tanpa pusat (file tetap valid)', (int) (new PDO('sqlite:'.$fg))->query('SELECT COUNT(*) FROM penilaian_kantah WHERE geom IS NULL')->fetchColumn() === $tanpaKoord);
$pg = null;

echo "F. Survei Lapangan: rekap sesuai hitungan manual\n";
[$st, $r] = $panggil($adm, 'POST', '/api/sampling?metode=lapangan', ['seed' => 20261026, 'target' => ['shift' => 35, 'luar_adm' => 35], 'jumlah_kontrol' => 10, 'klaster' => 'desa']);
$lb = $r['batch_id'];
$TL = fn () => TitikLapangan::where('batch_id', $lb);
$simpanL = function (TitikLapangan $t, array $isi, int $durasi) use ($panggil) {
    DB::table('titik_lapangan')->where('id', $t->id)->update(['status_antrian' => 'sedang', 'mulai_pada' => now()->subSeconds(120)]);
    return $panggil(User::find($t->surveyor_id), 'POST', "/api/lapangan/titik/{$t->id}", $isi + ['jenis' => $t->jenis_tampil, 'durasi_detik' => $durasi]);
};
$tigaPts = function (TitikLapangan $t, float $ox, float $oy) { $c = Tm3::maju($t->lon, $t->lat); return [['nama' => 'B1', 'x' => $c['x'] + $ox - 5, 'y' => $c['y'] + $oy - 5], ['nama' => 'B2', 'x' => $c['x'] + $ox + 5, 'y' => $c['y'] + $oy - 5], ['nama' => 'B3', 'x' => $c['x'] + $ox, 'y' => $c['y'] + $oy + 10]]; };
$sh = $TL()->where('sumber', '!=', 'kontrol')->where('jenis_tampil', 'shift')->orderBy('id')->take(5)->get();
$lu = $TL()->where('sumber', '!=', 'kontrol')->where('jenis_tampil', 'luar_adm')->orderBy('id')->take(4)->get();
$ko = $TL()->where('sumber', 'kontrol')->orderBy('id')->take(3)->get();
t('data uji: 5 Shift, 4 Di Luar ADM, 3 kontrol', $sh->count() === 5 && $lu->count() === 4 && $ko->count() === 3);
// Vektor Shift terkonfirmasi (dx,dy): (3,4) (−6,8) (0,−5) (2,−11); durasi 2, 4, 5, 60 -> 2 dan 4 ditandai
foreach ([[3, 4, 2], [-6, 8, 4], [0, -5, 5], [2, -11, 60]] as $i => [$ox, $oy, $d]) {
    [$s] = $simpanL($sh[$i], ['status' => 'terkonfirmasi', 'akurasi' => 'fix', 'pdop' => 1.5, 'titik_batas' => $tigaPts($sh[$i], $ox, $oy)], $d);
    if ($s !== 200) { echo "   (simpan Shift $i gagal $s)\n"; }
}
$simpanL($sh[4], ['status' => 'bukan'], 60);
$simpanL($lu[0], ['status' => 'terkonfirmasi', 'letak_adm' => 'desa_lain', 'catatan' => '=1+1'], 60);
$simpanL($lu[1], ['status' => 'terkonfirmasi', 'letak_adm' => 'melintasi'], 60);
$simpanL($lu[2], ['status' => 'bukan', 'letak_adm' => 'di_dalam'], 60);
$simpanL($lu[3], ['status' => 'tidak_pasti'], 60);
foreach ([['terkonfirmasi', 'desa_lain'], ['bukan', 'di_dalam'], ['bukan', 'di_dalam']] as $i => [$s, $l]) {
    // Kontrol Shift yang ditandai "terkonfirmasi" tetap wajib 3 titik batas; vektornya TIDAK boleh masuk RMSE/CE95 klaim.
    $isiK = $ko[$i]->jenis_tampil === 'shift' ? ['status' => $s] + ($s === 'terkonfirmasi' ? ['akurasi' => 'fix', 'titik_batas' => $tigaPts($ko[$i], 40, 40)] : []) : ['status' => $s, 'letak_adm' => $l];
    [$sk] = $simpanL($ko[$i], $isiK, 60);
    if ($sk !== 200) { echo "   (simpan kontrol $i gagal $sk)\n"; }
}
[$st, $rl] = $panggil($koor, 'GET', '/api/lapangan/rekap');
$js = collect($rl['per_jenis'])->firstWhere('jenis', 'shift'); $jl = collect($rl['per_jenis'])->firstWhere('jenis', 'luar_adm');
t('Shift: selesai 5, terkonfirmasi 4, bukan 1; tingkat 4/5 = 0,8; Wilson 0,3755 – 0,9638', $js['selesai'] === 5 && $js['terkonfirmasi'] === 4 && $js['bukan'] === 1 && wil($js['tingkat_konfirmasi'], 0.8, 0.375528, 0.963777, 5));
t('Di Luar ADM: selesai 4, terkonf. 2, bukan 1, ragu 1; tingkat 2/3 = 0,6667; Wilson 0,2077 – 0,9385', $jl['selesai'] === 4 && $jl['terkonfirmasi'] === 2 && $jl['bukan'] === 1 && $jl['tidak_pasti'] === 1 && wil($jl['tingkat_konfirmasi'], 0.666667, 0.207655, 0.93851, 3));
$pr = $rl['pergeseran'];
t('pergeseran n = 4 vektor (kontrol & non-terkonfirmasi tidak ikut)', $pr['n'] === 4 && count($pr['dx']) === 4 && collect($pr['dx'])->map(fn ($v) => round($v, 1))->sort()->values()->all() === [-6.0, 0.0, 2.0, 3.0]);
t('RMSE x = 3,5000; RMSE y = 7,5166; RMSE r = 8,2916', dekat($pr['rmse_x'], 3.5, 0.005) && dekat($pr['rmse_y'], 7.516648, 0.005) && dekat($pr['rmse_r'], 8.291562, 0.005));
t('CE95 = 1,7308 × 8,2916 = 14,3510 m; median besar = (5 + 10) / 2 = 7,5 m', dekat($pr['ce95'], 14.351035, 0.01) && dekat($pr['median_besar'], 7.5, 0.005));
$ar = collect($pr['arah'])->pluck('jumlah', 'arah');
t('sebaran arah: timur laut 1, barat laut 1, selatan 2, lainnya 0 (Σ = 4)', $ar['timur laut'] === 1 && $ar['barat laut'] === 1 && $ar['selatan'] === 2 && $ar['utara'] + $ar['timur'] + $ar['tenggara'] + $ar['barat daya'] + $ar['barat'] === 0 && $ar->sum() === 4);
t('FN kontrol: 3 selesai, 1 anomali; Wilson 1/3 = 0,0615 – 0,7923', $rl['kontrol']['n'] === 3 && $rl['kontrol']['anomali'] === 1 && $rl['kontrol']['bukan'] === 2 && wil($rl['kontrol']['fn_kontrol'], 0.333333, 0.06149, 0.792345, 3));
t('letak ADM klaim: desa_lain 1, melintasi 1, di_dalam 1, ragu 1 (kontrol tidak dihitung)', $rl['letak_adm'] === ['desa_lain' => 1, 'melintasi' => 1, 'di_dalam' => 1, 'tidak_pasti' => 1]);
t('penanda < 5 detik: 2 titik (durasi 2 dan 4); durasi 5 tidak ditandai', count($rl['ditandai_cepat']) === 2 && collect($rl['ditandai_cepat'])->pluck('durasi_detik')->sort()->values()->all() === [2, 4]);
t('per surveyor: Σ selesai = 12, Σ ditandai_cepat = 2, rata durasi terisi', collect($rl['per_surveyor'])->sum('selesai') === 12 && collect($rl['per_surveyor'])->sum('ditandai_cepat') === 2 && collect($rl['per_surveyor'])->every(fn ($s) => $s['rata_durasi_detik'] !== null));

echo "G. Ekspor Survei Lapangan: CSV dan GeoPackage\n";
$resL = $respon($koor, '/api/ekspor?metode=lapangan&format=csv');
[$kolL, $barL] = $bacaCsv($resL->getContent());
t('CSV lapangan: 200; 80 baris (semua titik, termasuk belum selesai); kolom diakhiri lon, lat', $resL->getStatusCode() === 200 && count($barL) === 80 && array_slice($kolL, -2) === ['lon', 'lat'] && str_contains($resL->headers->get('Content-Disposition'), "survei_lapangan_$lb.csv"));
$b0 = collect($barL)->firstWhere('titik_id', $sh[0]->id); $c0 = Tm3::maju($sh[0]->lon, $sh[0]->lat);
t('baris Shift (3;4): dx 3, dy 4, besar 5, azimut 36,9°, 3 titik batas, zona 48.2, solusi dalam string titik_batas', dekat((float) $b0['dx_m'], 3.0, 0.006) && dekat((float) $b0['dy_m'], 4.0, 0.006) && dekat((float) $b0['besar_m'], 5.0, 0.01) && dekat((float) $b0['azimut_derajat'], 36.9, 0.1) && $b0['jumlah_titik_batas'] === '3' && $b0['zona_tm3'] === '48.2' && str_starts_with($b0['titik_batas'], 'B1:') && str_ends_with(explode(';', $b0['titik_batas'])[0], ':fix'));
t('x/y pusat peta = hasil proyeksi TM-3; ditandai_cepat 1 (durasi 2 detik)', dekat((float) $b0['x_pusat_peta'], round($c0['x'], 2), 0.01) && dekat((float) $b0['y_pusat_peta'], round($c0['y'], 2), 0.01) && $b0['ditandai_cepat'] === '1' && $b0['durasi_detik'] === '2');
t('sumber: 10 kontrol + 70 klaim; hanya CSV koordinator memuat kolom sumber', collect($barL)->where('sumber', 'kontrol')->count() === 10 && in_array('sumber', $kolL, true));
t('catatan "=1+1" diberi apostrof; baris belum selesai: status, dx_m, ditandai_cepat kosong', collect($barL)->firstWhere('titik_id', $lu[0]->id)['catatan'] === "'=1+1" && ($bs = collect($barL)->first(fn ($r) => $r['status'] === '')) && $bs['dx_m'] === '' && $bs['ditandai_cepat'] === '');
$resLG = $respon($adm, '/api/ekspor?metode=lapangan&format=gpkg'); $fl = $simpanGpkg($resLG, 'uji_lapangan.gpkg');
$pl = new PDO('sqlite:'.$fl);
t('GPKG lapangan: 80 fitur; integrity ok; SRS 4326', (int) $pl->query('SELECT COUNT(*) FROM survei_lapangan')->fetchColumn() === 80 && $pl->query('PRAGMA integrity_check')->fetchColumn() === 'ok' && $pl->query("SELECT srs_id FROM gpkg_geometry_columns WHERE table_name='survei_lapangan'")->fetchColumn() == 4326);
$g = $pl->query("SELECT geom, dx_m, dy_m, besar_m, ditandai_cepat, dikonfirmasi_aparat FROM survei_lapangan WHERE titik_id='{$sh[0]->id}'")->fetch(PDO::FETCH_ASSOC);
t('geometri = lat/lon titik; dx 3, dy 4 (REAL); ditandai_cepat 1 (BOOLEAN)', dekat(unpack('e', substr($g['geom'], 13, 8))[1], (float) $sh[0]->lon, 1e-9) && dekat(unpack('e', substr($g['geom'], 21, 8))[1], (float) $sh[0]->lat, 1e-9) && dekat((float) $g['dx_m'], 3.0, 0.006) && (int) $g['ditandai_cepat'] === 1);
$pl = null;
t('surveyor/penilai tetap ditolak untuk ekspor lapangan', $respon($sv2, '/api/ekspor?metode=lapangan&format=csv')->getStatusCode() === 403 && $respon($penilaiUser, '/api/ekspor?metode=lapangan')->getStatusCode() === 403);

echo "H. Batch baru tanpa penilaian: rekap kosong tidak error, angka null (bukan 0)\n";
[$st, $rb] = $panggil($adm, 'POST', '/api/sampling?metode=lapangan', ['seed' => 9, 'target' => ['shift' => 5, 'luar_adm' => 5], 'jumlah_kontrol' => 2, 'ganti_batch_aktif' => true]);
[$st, $rz] = $panggil($koor, 'GET', '/api/lapangan/rekap');
t('selesai 0; RMSE/CE95/median null; sebaran arah nol; daftar penanda kosong', $st === 200 && $rz['selesai'] === 0 && $rz['pergeseran']['n'] === 0 && $rz['pergeseran']['rmse_r'] === null && $rz['pergeseran']['ce95'] === null && $rz['pergeseran']['median_besar'] === null && collect($rz['pergeseran']['arah'])->sum('jumlah') === 0 && $rz['ditandai_cepat'] === [] && $rz['per_surveyor'] === []);
t('tingkat konfirmasi tanpa penyebut = null; FN kontrol = null', collect($rz['per_jenis'])->every(fn ($j) => $j['tingkat_konfirmasi'] === null) && $rz['kontrol']['fn_kontrol'] === null);
t('ekspor batch lama tetap bisa lewat ?batch=; tanpa ?batch memakai batch aktif (12 titik)', count($bacaCsv($respon($koor, "/api/ekspor?metode=lapangan&batch=$lb")->getContent())[1]) === 80 && count($bacaCsv($respon($koor, '/api/ekspor?metode=lapangan')->getContent())[1]) === 12);

echo "\nHasil: $ok lulus, $fail gagal\n";
exit($fail ? 1 : 0);

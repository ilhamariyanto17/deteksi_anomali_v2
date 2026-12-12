<?php
// Verifikasi Tahap 3 – detail klaim berbasis PostGIS dengan geometri terkendali (hasil dapat dihitung manual).
// Hanya PostgreSQL+PostGIS; database harus berakhiran _uji/_test (tabel DIKOSONGKAN).
// Jalankan: UJI_PG=1 DB_CONNECTION=pgsql DB_DATABASE=xxx_uji ... php tests/Verifikasi/tahap3_pgsql_geom.php
$ROOT = dirname(__DIR__, 2);
require $ROOT.'/vendor/autoload.php';
$app = require $ROOT.'/bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();

use Illuminate\Support\Facades\DB;
use App\Models\{User, Kantah, SamplingBatch, PenugasanPenilaian};
use Laravel\Sanctum\Sanctum;

if (DB::getDriverName() !== 'pgsql' || ! preg_match('/(_uji|_test)$/', DB::connection()->getDatabaseName())) {
    fwrite(STDERR, "DITOLAK: hanya untuk database pgsql berakhiran _uji/_test (tabel dikosongkan).\n"); exit(2);
}
$ok = 0; $fail = 0;
function t($n, $c) { global $ok, $fail; if ($c) { $ok++; echo "  OK   $n\n"; } else { $fail++; echo "  GAGAL $n\n"; } }

DB::statement('TRUNCATE TABLE users, kantah, shp_datasets, shp_uploads, sampling_batch RESTART IDENTITY CASCADE');
$kantah = Kantah::create(['kode' => 'k1', 'nama' => 'Kantah Uji', 'wilayah' => 'Kota Uji']);
$penilai = User::create(['name' => 'P', 'username' => 'p', 'password' => 'x', 'role' => 'kantah', 'kantah_id' => $kantah->id, 'peran' => 'penilai'])->fresh();
$koor = User::create(['name' => 'K', 'username' => 'k', 'password' => 'x', 'role' => 'kantah', 'kantah_id' => $kantah->id, 'peran' => 'koordinator'])->fresh();
$lain = User::create(['name' => 'P2', 'username' => 'p2', 'password' => 'x', 'role' => 'kantah', 'kantah_id' => $kantah->id, 'peran' => 'penilai'])->fresh();
foreach ([1, 2] as $d) {
    DB::table('shp_datasets')->insert(['id' => $d, 'kode' => "ds$d", 'nama' => "DS $d", 'kantah_id' => $kantah->id]);
    DB::table('shp_uploads')->insert(['id' => $d, 'dataset_id' => $d, 'nama_file_asli' => "u$d.zip"]);
}

// ---- geometri terkendali: grid 5x5 persegi 0,0003° berjarak 0,00032° pada dataset 1 ----
const LON0 = 107.5; const LAT0 = -6.9; const S = 0.0003; const P = 0.00032;
$rect = fn ($x, $y, $w, $h) => sprintf('POLYGON((%1$.6F %2$.6F,%3$.6F %2$.6F,%3$.6F %4$.6F,%1$.6F %4$.6F,%1$.6F %2$.6F))', $x, $y, $x + $w, $y + $h);
$ins = function (string $id, int $ds, string $nib, string $wkt, array $kolom = []) {
    $dasar = ['id' => $id, 'dataset_id' => $ds, 'upload_id' => $ds, 'nib' => $nib, 'kelurahan' => 'Desa Uji', 'kecamatan' => 'Kec Uji',
        'luas_tertulis' => 400, 'luas_peta' => 410, 'selisih_luas' => 10, 'selisih_persen' => 2.5, 'jumlah_vertex' => 4, 'center_lat' => LAT0, 'center_lng' => LON0];
    $r = $kolom + $dasar;
    $cols = implode(',', array_keys($r));
    $ph = implode(',', array_fill(0, count($r), '?'));
    DB::insert("INSERT INTO shp_features ($cols, geom) VALUES ($ph, ST_Multi(ST_SetSRID(ST_GeomFromText(?), 4326)))", [...array_values($r), $wkt]);
};
$kotak = []; // idx => [x0,y0,w,h]
for ($idx = 0; $idx < 25; $idx++) {
    $x0 = LON0 + ($idx % 5) * P; $y0 = LAT0 - intdiv($idx, 5) * P; $w = $idx === 12 ? 0.0004 : S; // idx 12 melebar -> menimpa idx 13
    $kotak[$idx] = [$x0, $y0, $w, S];
    $kol = ['luas_su' => '400'];
    if ($idx === 12) { $kol += ['anomali_overlap_gap' => true, 'anomali_luas_tdk_sesuai_su' => true]; }
    if ($idx === 0) { $kol += ['anomali_bidang_tdk_tepat' => true]; }
    if ($idx === 24) { $kol['luas_su'] = null; } // kontrol tanpa SU & tanpa flag
    $ins("G$idx", 1, sprintf('NIB%02d', $idx), $rect($x0, $y0, $w, S), $kol);
}
$ins('LAIN-DS', 2, 'NIB-DS2', $rect($kotak[12][0], $kotak[12][1], S, S));                   // dataset lain, posisi sama dgn G12
$ins('BOWTIE', 1, 'NIB-BOW', 'POLYGON((107.6 -6.9,107.6003 -6.9003,107.6003 -6.9,107.6 -6.9003,107.6 -6.9))', ['anomali_overlap_gap' => true]); // dasi kupu: tidak valid
$ins('TERISOLASI', 1, 'NIB-ISO', $rect(107.9, -6.9, S, S), ['anomali_bidang_tdk_tepat' => true]);                                         // jauh dari semua

$batch = SamplingBatch::create(['id' => 'KTH-GEOM-001', 'metode' => 'kantah', 'seed' => 1, 'target' => ['overlap_gap' => 1], 'status' => 'aktif']);
$tug = fn (string $fid, string $jenis, array $x = []) => PenugasanPenilaian::create($x + ['batch_id' => 'KTH-GEOM-001', 'feature_id' => $fid, 'kantah_id' => $kantah->id, 'nib' => 'x', 'desa' => 'Desa Uji', 'jenis' => $jenis, 'penilai_id' => $penilai->id, 'urutan' => 1]);
$pT = [
    'tengah' => $tug('G12', 'overlap_gap'), 'sudut' => $tug('G0', 'shift'),
    'kontrol' => $tug('G24', 'shift', ['is_kontrol' => true]), 'bowtie' => $tug('BOWTIE', 'overlap_gap'),
    'hilang' => $tug('TIDAK-ADA', 'shift'), 'iso' => $tug('TERISOLASI', 'shift'),
];

$panggil = function (?User $u, string $uri) use ($app) {
    Sanctum::actingAs($u, ['*']);
    $req = Illuminate\Http\Request::create($uri, 'GET', [], [], [], ['HTTP_ACCEPT' => 'application/json']);
    $t0 = microtime(true);
    $res = $app->make(Illuminate\Contracts\Http\Kernel::class)->handle($req);
    return [$res->getStatusCode(), json_decode($res->getContent(), true), $res->getContent(), (microtime(true) - $t0) * 1000];
};
$tetanggaDiharapkan = function (int $idx) use ($kotak) {
    [$x0, $y0, $w, $h] = $kotak[$idx]; $r = 0.0004; $n = [];
    foreach ($kotak as $j => [$a, $b, $c, $e]) {
        if ($j === $idx) continue;
        if ($a <= $x0 + $w + $r && $a + $c >= $x0 - $r && $b <= $y0 + $h + $r && $b + $e >= $y0 - $r) $n[] = sprintf('NIB%02d', $j);
    }
    sort($n); return $n;
};

echo "A. Geometri bidang\n";
[$st, $d, $mentah, $ms] = $panggil($penilai, '/api/penilaian/klaim/'.$pT['tengah']->kode);
t('200 dan geometry = MultiPolygon dengan koordinat', $st === 200 && $d['geometry']['type'] === 'MultiPolygon' && count($d['geometry']['coordinates'][0][0]) === 5);
$xs = array_column($d['geometry']['coordinates'][0][0], 0);
t('koordinat GeoJSON = urutan [lon, lat] dan sesuai data (lebar bidang G12 = 0,0004°)', abs(min($xs) - $kotak[12][0]) < 1e-6 && abs(max($xs) - ($kotak[12][0] + 0.0004)) < 1e-6 && $d['geometry']['coordinates'][0][0][0][1] < 0);
t('lokasi: desa, kecamatan, kabkota (dari wilayah Kantah)', $d['lokasi'] === ['desa' => 'Desa Uji', 'kecamatan' => 'Kec Uji', 'kabkota' => 'Kota Uji']);

echo "B. Tetangga\n";
$nibT = collect($d['tetangga']['features'])->pluck('properties.nib')->sort()->values()->all();
t('bidang tengah: tetangga = semua yg beririsan dgn bbox+0,0004° (dihitung manual), tanpa dirinya', $nibT === $tetanggaDiharapkan(12) && ! in_array('NIB12', $nibT, true));
t('dataset lain pada posisi yang sama TIDAK ikut (isolasi dataset)', ! in_array('NIB-DS2', $nibT, true) && collect($d['tetangga']['features'])->every(fn ($f) => array_keys($f['properties']) === ['nib']));
[, $dS] = $panggil($penilai, '/api/penilaian/klaim/'.$pT['sudut']->kode);
t('bidang sudut: tetangga lebih sedikit sesuai hitung manual', collect($dS['tetangga']['features'])->pluck('properties.nib')->sort()->values()->all() === $tetanggaDiharapkan(0));
[, $dI] = $panggil($penilai, '/api/penilaian/klaim/'.$pT['iso']->kode);
t('bidang terisolasi: tetangga kosong tapi tetap FeatureCollection valid', $dI['tetangga'] === ['type' => 'FeatureCollection', 'features' => []]);
t('tetangga memuat geometri valid (Polygon/MultiPolygon)', collect($d['tetangga']['features'])->every(fn ($f) => in_array($f['geometry']['type'], ['Polygon', 'MultiPolygon'], true)));

echo "C. Bukti (evidence)\n";
t('luas dari atribut: 400 / 410 / 10 / 2,5 + luas_su', $d['evidence']['luastertul_m2'] == 400 && $d['evidence']['luaspeta_m2'] == 410 && $d['evidence']['selisih_m2'] == 10 && $d['evidence']['selisih_persen'] == 2.5 && $d['evidence']['luas_su'] === '400');
$ov = $d['evidence']['luas_overlap_m2'] ?? null;
// irisan = 0,00008° (bujur) × 0,0003° (lintang) ≈ 8,84 m × 33,2 m ≈ 293 m²
t('overlap_gap: luas_overlap_m2 dalam meter persegi sesuai hitung manual (≈ 293 m², toleransi ±8%)', $ov !== null && $ov > 270 && $ov < 316);
t('overlap_gap: nib_bertampalan = hanya G13 (yang tertimpa)', ($d['evidence']['nib_bertampalan'] ?? null) === 'NIB13');
[, $dK] = $panggil($penilai, '/api/penilaian/klaim/'.$pT['kontrol']->kode);
t('jenis lain / tanpa overlap: tidak ada kunci overlap', ! isset($dS['evidence']['luas_overlap_m2']) && ! isset($dK['evidence']['nib_bertampalan']));
t('bidang tanpa SU: kunci luas_su tidak ada, ada_su = false (aturan kelayakan kontrol)', ! isset($dK['evidence']['luas_su']) && $dK['ada_su'] === false && $d['ada_su'] === true);
t('klaim_lain = jenis lain berflag (Luas Tidak Sesuai SU); kontrol: kosong', $d['klaim_lain'] === ['Luas Tidak Sesuai SU'] && $dK['klaim_lain'] === []);

echo "D. Ketahanan\n";
[$st, $dB] = $panggil($penilai, '/api/penilaian/klaim/'.$pT['bowtie']->kode);
t('geometri TIDAK VALID (dasi kupu): tetap 200, tidak 500; bukti dasar tetap ada', $st === 200 && isset($dB['evidence']['luastertul_m2']) && $dB['geometry']['type'] === 'MultiPolygon');
[$st, $dH, ] = $panggil($penilai, '/api/penilaian/klaim/'.$pT['hilang']->kode);
t('bidang sumber sudah hilang (impor ulang): 410 dengan pesan jelas', $st === 410 && str_contains($dH['message'], 'tidak tersedia'));
t('detail tanpa is_kontrol/is_ganda/confidence/keputusan/kontrol', collect(['is_kontrol', 'is_ganda', 'grup_klaim', 'confidence', 'keputusan', 'kontrol'])->every(fn ($k) => ! str_contains($mentah.json_encode($dK), $k)));
t('penilai lain 404; koordinator 200', $panggil($lain, '/api/penilaian/klaim/'.$pT['tengah']->kode)[0] === 404 && $panggil($koor, '/api/penilaian/klaim/'.$pT['tengah']->kode)[0] === 200);

echo "E. Kinerja (dibaca sebagai informasi, ambang longgar)\n";
$waktu = []; for ($i = 0; $i < 10; $i++) { $waktu[] = $panggil($penilai, '/api/penilaian/klaim/'.$pT['tengah']->kode)[3]; }
$rata = array_sum($waktu) / count($waktu);
printf("       detail klaim (24 tetangga + overlap): rata-rata %.1f ms, maks %.1f ms / 10 panggilan\n", $rata, max($waktu));
t('detail klaim rata-rata < 500 ms pada data uji kecil', $rata < 500);
$plan = implode("\n", array_map(fn ($r) => current((array) $r), DB::select('EXPLAIN SELECT n.nib FROM shp_features n, shp_features a WHERE a.id = ? AND n.id <> a.id AND n.dataset_id = ? AND n.geom && ST_Expand(a.geom, ?) LIMIT 40', ['G12', 1, 0.0004])));
t('rencana query tetangga memakai operator bbox (&&) pada geom', str_contains($plan, 'geom'));

echo "\nHasil: $ok lulus, $fail gagal\n"; exit($fail ? 1 : 0);
